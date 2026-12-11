<?php

namespace App\Controller;

use App\Service\GestionnaireWebhookStripe;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Routing\Attribute\Route;

final readonly class WebhookStripeController
{
    public function __construct(
        private GestionnaireWebhookStripe $gestionnaireWebhookStripe,
    ) {
    }

    #[Route('/api/webhooks/stripe', name: 'webhook_stripe', methods: ['POST'])]
    public function __invoke(Request $requete): JsonResponse
    {
        $contenuBrut = $requete->getContent();
        $enteteSignature = (string) $requete->headers->get('Stripe-Signature', '');

        $traite = $this->gestionnaireWebhookStripe->traiter($contenuBrut, $enteteSignature);

        return new JsonResponse([
            'statut' => $traite ? 'traite' : 'deja_traite',
        ]);
    }
}
