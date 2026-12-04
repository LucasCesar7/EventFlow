<?php

namespace App\Service\Paiement;

/**
 * Levée lorsque le service de paiement externe est injoignable ou mal configuré.
 */
final class PaiementIndisponibleException extends \RuntimeException
{
}
