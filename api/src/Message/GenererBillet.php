<?php

namespace App\Message;

/**
 * Message asynchrone déposé dans RabbitMQ dès qu'une inscription est confirmée ou payée.
 */
final readonly class GenererBillet
{
    public function __construct(
        public int $inscriptionId,
    ) {
    }
}
