<?php

namespace App\Service;

use App\Entity\EvenementStripeTraite;
use App\Entity\Inscription;
use App\Enum\StatutInscription;
use App\Message\GenererBillet;
use App\Repository\InscriptionRepository;
use Doctrine\DBAL\Exception\UniqueConstraintViolationException;
use Doctrine\ORM\EntityManagerInterface;
use Psr\Log\LoggerInterface;
use Stripe\Exception\SignatureVerificationException;
use Stripe\Webhook;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpKernel\Exception\BadRequestHttpException;
use Symfony\Component\Messenger\MessageBusInterface;

/**
 * Vérifie et traite de façon idempotente les webhooks envoyés par Stripe.
 */
final readonly class GestionnaireWebhookStripe
{
    public function __construct(
        private EntityManagerInterface $gestionnaireEntites,
        private InscriptionRepository $depotInscription,
        #[Autowire('%env(STRIPE_WEBHOOK_SECRET)%')]
        private string $secretWebhookStripe,
        private MessageBusInterface $busMessages,
        private LoggerInterface $journal,
    ) {
    }

    /**
     * Retourne true si l'événement vient d'être traité, false s'il avait déjà été traité (idempotence).
     */
    public function traiter(string $contenuBrut, string $enteteSignature): bool
    {
        if ('' === trim($this->secretWebhookStripe)) {
            throw new BadRequestHttpException('Le secret webhook Stripe n\'est pas configuré.');
        }

        try {
            $evenementStripe = Webhook::constructEvent(
                $contenuBrut,
                $enteteSignature,
                $this->secretWebhookStripe,
            );
        } catch (SignatureVerificationException|\UnexpectedValueException $erreur) {
            throw new BadRequestHttpException('Signature webhook Stripe invalide.', $erreur);
        }

        $inscriptionConfirmeeId = null;

        try {
            $traite = $this->gestionnaireEntites->wrapInTransaction(function () use ($evenementStripe, &$inscriptionConfirmeeId): bool {
                // Idempotence : si cet événement Stripe a déjà été traité, on ne refait rien
                if (null !== $this->gestionnaireEntites->find(EvenementStripeTraite::class, $evenementStripe->id)) {
                    return false;
                }

                $this->gestionnaireEntites->persist(
                    new EvenementStripeTraite($evenementStripe->id, $evenementStripe->type),
                );

                if ('checkout.session.completed' === $evenementStripe->type) {
                    $inscriptionConfirmeeId = $this->confirmerPaiement($evenementStripe->data->object);
                } elseif ('checkout.session.expired' === $evenementStripe->type) {
                    $this->expirerSession($evenementStripe->data->object);
                }

                return true;
            });
        } catch (UniqueConstraintViolationException) {
            // Deux appels exactement simultanés pour le même événement Stripe
            return false;
        }

        if (null !== $inscriptionConfirmeeId) {
            try {
                $this->busMessages->dispatch(new GenererBillet($inscriptionConfirmeeId));
            } catch (\Throwable $erreur) {
                $this->journal->error('Impossible de déposer le message GenererBillet après webhook Stripe.', [
                    'inscriptionId' => $inscriptionConfirmeeId,
                    'erreur' => $erreur->getMessage(),
                ]);
            }
        }

        return $traite;
    }

    private function confirmerPaiement(object $session): ?int
    {
        $inscription = $this->trouverInscriptionDepuisSession($session);
        if (null === $inscription) {
            return null;
        }

        if (StatutInscription::EN_ATTENTE_PAIEMENT === $inscription->getStatut()) {
            $inscription->setStatut(StatutInscription::PAYEE);

            return $inscription->getId();
        }

        return null;
    }

    private function expirerSession(object $session): void
    {
        $inscription = $this->trouverInscriptionDepuisSession($session);
        if (null === $inscription) {
            return;
        }

        if (StatutInscription::EN_ATTENTE_PAIEMENT === $inscription->getStatut()) {
            $this->gestionnaireEntites->remove($inscription);
        }
    }

    private function trouverInscriptionDepuisSession(object $session): ?Inscription
    {
        $inscriptionId = $session->metadata->inscription_id ?? null;
        if (null !== $inscriptionId && ctype_digit((string) $inscriptionId)) {
            $inscription = $this->depotInscription->find((int) $inscriptionId);
            if (null !== $inscription) {
                return $inscription;
            }
        }

        $sessionId = $session->id ?? null;
        if (\is_string($sessionId) && '' !== $sessionId) {
            return $this->depotInscription->findOneBy(['sessionPaiementId' => $sessionId]);
        }

        return null;
    }
}
