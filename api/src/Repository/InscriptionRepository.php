<?php

namespace App\Repository;

use App\Entity\Event;
use App\Entity\Inscription;
use App\Entity\User;
use App\Enum\StatutInscription;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/**
 * @extends ServiceEntityRepository<Inscription>
 */
class InscriptionRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, Inscription::class);
    }

    /**
     * Compte les inscriptions qui occupent une place (tout sauf annulée).
     */
    public function compterActivesPourEvenement(Event $evenement): int
    {
        return (int) $this->createQueryBuilder('i')
            ->select('COUNT(i.id)')
            ->andWhere('i.evenement = :evenement')
            ->andWhere('i.statut != :annulee')
            ->setParameter('evenement', $evenement)
            ->setParameter('annulee', StatutInscription::ANNULEE)
            ->getQuery()
            ->getSingleScalarResult();
    }

    public function existePourUtilisateurEtEvenement(User $utilisateur, Event $evenement): bool
    {
        return null !== $this->findOneBy([
            'utilisateur' => $utilisateur,
            'evenement' => $evenement,
        ]);
    }
}
