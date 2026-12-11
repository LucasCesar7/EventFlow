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

    public function compterActivesParEvenements(array $evenements): array
    {
        if ([] === $evenements) {
            return [];
        }

        $lignes = $this->createQueryBuilder('i')
            ->select('IDENTITY(i.evenement) AS evenementId', 'COUNT(i.id) AS total')
            ->andWhere('i.evenement IN (:evenements)')
            ->andWhere('i.statut != :annulee')
            ->setParameter('evenements', $evenements)
            ->setParameter('annulee', StatutInscription::ANNULEE)
            ->groupBy('i.evenement')
            ->getQuery()
            ->getArrayResult();

        $compteurs = [];
        foreach ($lignes as $ligne) {
            $compteurs[(int) $ligne['evenementId']] = (int) $ligne['total'];
        }

        return $compteurs;
    }

    /**
     * Supprime les inscriptions en attente de paiement créées avant la date limite
     * et retourne le nombre de places libérées.
     */
    public function supprimerEnAttenteExpirees(\DateTimeImmutable $dateLimite): int
    {
        return (int) $this->createQueryBuilder('i')
            ->delete()
            ->andWhere('i.statut = :statut')
            ->andWhere('i.dateInscription < :dateLimite')
            ->setParameter('statut', StatutInscription::EN_ATTENTE_PAIEMENT)
            ->setParameter('dateLimite', $dateLimite)
            ->getQuery()
            ->execute();
    }
}
