<?php

namespace App\Entity;

use App\Enum\StatutInscription;
use App\Repository\InscriptionRepository;
use Doctrine\ORM\Mapping as ORM;

#[ORM\Entity(repositoryClass: InscriptionRepository::class)]
#[ORM\UniqueConstraint(
    name: 'uniq_inscription_utilisateur_evenement',
    columns: ['utilisateur_id', 'evenement_id'],
)]
class Inscription
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\ManyToOne]
    #[ORM\JoinColumn(name: 'utilisateur_id', nullable: false, onDelete: 'CASCADE')]
    private User $utilisateur;

    #[ORM\ManyToOne]
    #[ORM\JoinColumn(name: 'evenement_id', nullable: false, onDelete: 'CASCADE')]
    private Event $evenement;

    #[ORM\Column]
    private \DateTimeImmutable $dateInscription;

    #[ORM\Column(enumType: StatutInscription::class)]
    private StatutInscription $statut = StatutInscription::CONFIRMEE;

    public function __construct(
        User $utilisateur,
        Event $evenement,
        StatutInscription $statut = StatutInscription::CONFIRMEE,
    ) {
        $this->utilisateur = $utilisateur;
        $this->evenement = $evenement;
        $this->statut = $statut;
        $this->dateInscription = new \DateTimeImmutable();
    }

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getUtilisateur(): User
    {
        return $this->utilisateur;
    }

    public function getEvenement(): Event
    {
        return $this->evenement;
    }

    public function getDateInscription(): \DateTimeImmutable
    {
        return $this->dateInscription;
    }

    public function getStatut(): StatutInscription
    {
        return $this->statut;
    }

    public function setStatut(StatutInscription $statut): static
    {
        $this->statut = $statut;

        return $this;
    }
}
