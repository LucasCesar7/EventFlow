<?php

namespace App\Entity;

use Doctrine\ORM\Mapping as ORM;

/**
 * Mémorise chaque événement webhook Stripe déjà traité pour garantir l'idempotence.
 */
#[ORM\Entity]
class EvenementStripeTraite
{
    #[ORM\Id]
    #[ORM\Column(length: 255)]
    private string $evenementStripeId;

    #[ORM\Column(length: 255)]
    private string $type;

    #[ORM\Column]
    private \DateTimeImmutable $traiteLe;

    public function __construct(string $evenementStripeId, string $type)
    {
        $this->evenementStripeId = $evenementStripeId;
        $this->type = $type;
        $this->traiteLe = new \DateTimeImmutable();
    }

    public function getEvenementStripeId(): string
    {
        return $this->evenementStripeId;
    }

    public function getType(): string
    {
        return $this->type;
    }

    public function getTraiteLe(): \DateTimeImmutable
    {
        return $this->traiteLe;
    }
}
