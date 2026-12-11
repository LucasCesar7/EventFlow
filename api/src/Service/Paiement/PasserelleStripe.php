<?php

namespace App\Service\Paiement;

use App\Entity\Inscription;
use Stripe\Exception\ApiErrorException;
use Stripe\StripeClient;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/**
 * Implémentation Stripe Checkout de la passerelle de paiement.
 */
final readonly class PasserelleStripe implements PasserellePaiement
{
    public function __construct(
        #[Autowire('%env(STRIPE_SECRET_KEY)%')]
        private string $cleSecreteStripe,
        #[Autowire('%env(FRONT_URL)%')]
        private string $urlFront,
    ) {
    }

    public function creerSessionPaiement(Inscription $inscription): SessionPaiement
    {
        if ('' === trim($this->cleSecreteStripe)) {
            throw new PaiementIndisponibleException('Le service de paiement Stripe n\'est pas configuré.');
        }

        $evenement = $inscription->getEvenement();
        $utilisateur = $inscription->getUtilisateur();
        $urlBase = rtrim($this->urlFront, '/');

        try {
            $client = new StripeClient($this->cleSecreteStripe);
            $session = $client->checkout->sessions->create([
                'mode' => 'payment',
                'customer_email' => $utilisateur->getEmail(),
                'line_items' => [[
                    'quantity' => 1,
                    'price_data' => [
                        'currency' => 'eur',
                        'unit_amount' => $evenement->getPrixCentimes(),
                        'product_data' => [
                            'name' => $evenement->getTitle(),
                        ],
                    ],
                ]],
                'metadata' => [
                    'inscription_id' => (string) $inscription->getId(),
                    'evenement_id' => (string) $evenement->getId(),
                ],
                'expires_at' => (new \DateTimeImmutable('+30 minutes'))->getTimestamp(),
                'success_url' => $urlBase.'/events?paiement=succes&inscription='.$inscription->getId(),
                'cancel_url' => $urlBase.'/events?paiement=annule&inscription='.$inscription->getId(),
            ]);
        } catch (ApiErrorException $erreur) {
            throw new PaiementIndisponibleException('Le service de paiement est temporairement indisponible. Veuillez réessayer plus tard.', previous: $erreur);
        }

        if (null === $session->url) {
            throw new PaiementIndisponibleException('Stripe n\'a pas renvoyé d\'URL de paiement.');
        }

        return new SessionPaiement(
            id: $session->id,
            url: $session->url,
        );
    }
}
