<?php

namespace App\Service;

use App\Entity\Event;
use App\Entity\Inscription;
use App\Entity\User;
use App\Enum\StatutInscription;
use App\Message\GenererBillet;
use App\Repository\InscriptionRepository;
use App\Service\Paiement\PaiementIndisponibleException;
use App\Service\Paiement\PasserellePaiement;
use Doctrine\DBAL\Exception\UniqueConstraintViolationException;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use Psr\Log\LoggerInterface;
use Symfony\Component\HttpKernel\Exception\ConflictHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\HttpKernel\Exception\ServiceUnavailableHttpException;
use Symfony\Component\HttpKernel\Exception\UnprocessableEntityHttpException;
use Symfony\Component\Messenger\MessageBusInterface;

final readonly class GestionnaireInscription
{
    public function __construct(
        private EntityManagerInterface $entityManager,
        private InscriptionRepository $inscriptionRepository,
        private PasserellePaiement $passerellePaiement,
        private MessageBusInterface $busMessages,
        private LoggerInterface $journal,
    ) {
    }

    public function inscrire(User $utilisateur, int $evenementId): Inscription
    {
        try {
            $inscription = $this->entityManager->wrapInTransaction(function () use ($utilisateur, $evenementId): Inscription {
                // Verrou pessimiste sur l'événement (SELECT ... FOR UPDATE sous PostgreSQL)
                $evenement = $this->entityManager->find(
                    Event::class,
                    $evenementId,
                    LockMode::PESSIMISTIC_WRITE,
                );

                if (null === $evenement) {
                    throw new NotFoundHttpException('Événement introuvable.');
                }

                if ($evenement->getStartsAt() <= new \DateTimeImmutable()) {
                    throw new UnprocessableEntityHttpException('Impossible de s\'inscrire à un événement passé.');
                }

                if ($this->inscriptionRepository->existePourUtilisateurEtEvenement($utilisateur, $evenement)) {
                    throw new ConflictHttpException('Vous êtes déjà inscrit à cet événement.');
                }

                $nbInscrits = $this->inscriptionRepository->compterActivesPourEvenement($evenement);
                if ($nbInscrits >= $evenement->getCapacity()) {
                    throw new ConflictHttpException('Cet événement est complet.');
                }

                $statutInitial = $evenement->estPayant()
                    ? StatutInscription::EN_ATTENTE_PAIEMENT
                    : StatutInscription::CONFIRMEE;

                $inscription = new Inscription($utilisateur, $evenement, $statutInitial);
                $this->entityManager->persist($inscription);

                return $inscription;
            });
        } catch (UniqueConstraintViolationException) {
            throw new ConflictHttpException('Vous êtes déjà inscrit à cet événement.');
        }

        // Événement gratuit : pas de passage par Stripe, on demande la génération du billet en asynchrone
        if (!$inscription->getEvenement()->estPayant()) {
            try {
                $this->busMessages->dispatch(new GenererBillet((int) $inscription->getId()));
            } catch (\Throwable $erreur) {
                $this->journal->error('Impossible de déposer le message GenererBillet dans RabbitMQ.', [
                    'inscriptionId' => $inscription->getId(),
                    'erreur' => $erreur->getMessage(),
                ]);
            }

            return $inscription;
        }

        // Appel réseau Stripe HORS transaction SQL pour ne pas maintenir le verrou
        try {
            $session = $this->passerellePaiement->creerSessionPaiement($inscription);
        } catch (PaiementIndisponibleException $erreur) {
            // Libération immédiate de la place pour que l'utilisateur puisse réessayer plus tard
            $this->entityManager->remove($inscription);
            $this->entityManager->flush();

            throw new ServiceUnavailableHttpException(null, $erreur->getMessage(), $erreur);
        }

        $inscription->setSessionPaiementId($session->id);
        $this->entityManager->flush();
        $inscription->setUrlPaiement($session->url);

        return $inscription;
    }
}
