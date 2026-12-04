<?php

namespace App\Service;

use App\Entity\Event;
use App\Entity\Inscription;
use App\Entity\User;
use App\Repository\InscriptionRepository;
use Doctrine\DBAL\Exception\UniqueConstraintViolationException;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\HttpKernel\Exception\ConflictHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\HttpKernel\Exception\UnprocessableEntityHttpException;

final readonly class GestionnaireInscription
{
    public function __construct(
        private EntityManagerInterface $entityManager,
        private InscriptionRepository $inscriptionRepository,
    ) {
    }

    public function inscrire(User $utilisateur, int $evenementId): Inscription
    {
        try {
            return $this->entityManager->wrapInTransaction(function () use ($utilisateur, $evenementId): Inscription {
                // Verrou pessimiste sur l'événement (SELECT ... FOR UPDATE sous PostgreSQL)
                $evenement = $this->entityManager->find(
                    Event::class,
                    $evenementId,
                    LockMode::PESSIMISTIC_WRITE,
                );

                if (null === $evenement) {
                    throw new NotFoundHttpException('Événement introuvable.');
                }

                if ($evenement->getStartsAt() <= new \DateTimeImmutable()) {
                    throw new UnprocessableEntityHttpException('Impossible de s\'inscrire à un événement passé.');
                }

                if ($this->inscriptionRepository->existePourUtilisateurEtEvenement($utilisateur, $evenement)) {
                    throw new ConflictHttpException('Vous êtes déjà inscrit à cet événement.');
                }

                $nbInscrits = $this->inscriptionRepository->compterActivesPourEvenement($evenement);
                if ($nbInscrits >= $evenement->getCapacity()) {
                    throw new ConflictHttpException('Cet événement est complet.');
                }

                $inscription = new Inscription($utilisateur, $evenement);
                $this->entityManager->persist($inscription);

                return $inscription;
            });
        } catch (UniqueConstraintViolationException) {
            throw new ConflictHttpException('Vous êtes déjà inscrit à cet événement.');
        }
    }
}
