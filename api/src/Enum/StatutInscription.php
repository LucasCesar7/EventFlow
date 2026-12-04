<?php

namespace App\Enum;

enum StatutInscription: string
{
    case CONFIRMEE = 'confirmee';
    case EN_ATTENTE_PAIEMENT = 'en_attente_paiement';
    case ANNULEE = 'annulee';
    case PAYEE = 'payee';
}
