<?php

namespace App\Service\Paiement;

use App\Entity\Inscription;

/**
 * Contrat d'intégration avec un prestataire de paiement en ligne.
 */
interface PasserellePaiement
{
    public function creerSessionPaiement(Inscription $inscription): SessionPaiement;
}
