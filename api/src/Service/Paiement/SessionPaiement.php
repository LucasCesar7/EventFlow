<?php

namespace App\Service\Paiement;

/**
 * Représente une session de paiement externe (ex. Stripe Checkout).
 */
final readonly class SessionPaiement
{
    public function __construct(
        public string $id,
        public string $url,
    ) {
    }
}
