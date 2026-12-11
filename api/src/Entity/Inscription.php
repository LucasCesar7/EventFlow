<?php

namespace App\Entity;

use ApiPlatform\Metadata\ApiProperty;
use ApiPlatform\Metadata\ApiResource;
use ApiPlatform\Metadata\Delete;
use ApiPlatform\Metadata\Get;
use ApiPlatform\Metadata\GetCollection;
use ApiPlatform\Metadata\Link;
use ApiPlatform\Metadata\Post;
use App\Enum\StatutInscription;
use App\Repository\InscriptionRepository;
use App\State\CreerInscriptionProcessor;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Serializer\Attribute\Groups;

#[ORM\Entity(repositoryClass: InscriptionRepository::class)]
#[ORM\UniqueConstraint(
    name: 'uniq_inscription_utilisateur_evenement',
    columns: ['utilisateur_id', 'evenement_id'],
)]
#[ApiResource(
    normalizationContext: ['groups' => ['inscription:lecture']],
    operations: [
        new GetCollection(
            uriTemplate: '/inscriptions',
            security: "is_granted('ROLE_USER')",
        ),
        new Get(
            uriTemplate: '/inscriptions/{id}',
            security: "is_granted('ROLE_USER') and object.getUtilisateur() == user",
        ),
        new Post(
            uriTemplate: '/events/{evenementId}/inscriptions',
            uriVariables: [
                'evenementId' => new Link(fromClass: Event::class),
            ],
            security: "is_granted('ROLE_USER')",
            read: false,
            deserialize: false,
            processor: CreerInscriptionProcessor::class,
        ),
        new Delete(
            uriTemplate: '/inscriptions/{id}',
            security: "is_granted('ROLE_USER') and object.getUtilisateur() == user",
        ),
    ],
)]
class Inscription
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    #[Groups(['inscription:lecture'])]
    private ?int $id = null;

    #[ORM\ManyToOne]
    #[ORM\JoinColumn(name: 'utilisateur_id', nullable: false, onDelete: 'CASCADE')]
    private User $utilisateur;

    #[ORM\ManyToOne]
    #[ORM\JoinColumn(name: 'evenement_id', nullable: false, onDelete: 'CASCADE')]
    #[Groups(['inscription:lecture'])]
    private Event $evenement;

    #[ORM\Column]
    #[Groups(['inscription:lecture'])]
    private \DateTimeImmutable $dateInscription;

    #[ORM\Column(enumType: StatutInscription::class)]
    #[Groups(['inscription:lecture'])]
    private StatutInscription $statut = StatutInscription::CONFIRMEE;

    /** Identifiant de la session Stripe Checkout associée (cs_test_...). */
    #[ORM\Column(length: 255, nullable: true)]
    private ?string $sessionPaiementId = null;

    /** URL temporaire de redirection vers Stripe Checkout (non stockée en base). */
    #[ApiProperty(writable: false)]
    #[Groups(['inscription:lecture'])]
    private ?string $urlPaiement = null;

    #[ORM\OneToOne(mappedBy: 'inscription', cascade: ['persist', 'remove'])]
    private ?Billet $billet = null;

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

    public function getSessionPaiementId(): ?string
    {
        return $this->sessionPaiementId;
    }

    public function setSessionPaiementId(?string $sessionPaiementId): static
    {
        $this->sessionPaiementId = $sessionPaiementId;

        return $this;
    }

    public function getUrlPaiement(): ?string
    {
        return $this->urlPaiement;
    }

    public function setUrlPaiement(?string $urlPaiement)
    {
        $this->urlPaiement = $urlPaiement;

        return $this;
    }

    public function getBillet(): ?Billet
    {
        return $this->billet;
    }

    public function setBillet(Billet $billet): static
    {
        // set the owning side of the relation if necessary
        if ($billet->getInscription() !== $this) {
            $billet->setInscription($this);
        }

        $this->billet = $billet;

        return $this;
    }
}
