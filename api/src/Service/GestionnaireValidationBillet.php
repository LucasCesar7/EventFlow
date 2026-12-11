<?php

namespace App\Service;

use App\Entity\Billet;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;

/**
 * Valide un billet scanné à l'entrée de façon atomique (verrou pessimiste).
 * Garantit qu'un billet ne peut être validé qu'une seule fois, même avec 2 scanners simultanés.
 */
final readonly class GestionnaireValidationBillet
{
    public function __construct(
        private EntityManagerInterface $gestionnaireEntites,
    ) {
    }

    /**
     * @return array{
     *     codeHttp: int,
     *     statut: 'valide'|'deja_utilise'|'inconnu',
     *     message: string,
     *     code: string,
     *     utiliseLe?: string,
     *     evenement?: string,
     *     participant?: string,
     * }
     */
    public function valider(string $code, ?\DateTimeImmutable $dateScan = null): array
    {
        $codeNettoye = trim($code);
        if ('' === $codeNettoye) {
            return [
                'codeHttp' => 404,
                'statut' => 'inconnu',
                'message' => 'Billet inconnu.',
                'code' => $codeNettoye,
            ];
        }

        return $this->gestionnaireEntites->wrapInTransaction(function () use ($codeNettoye, $dateScan): array {
            /** @var Billet|null $billet */
            $billet = $this->gestionnaireEntites
                ->createQuery('SELECT b FROM App\Entity\Billet b WHERE b.code = :code')
                ->setParameter('code', $codeNettoye)
                ->setLockMode(LockMode::PESSIMISTIC_WRITE)
                ->getOneOrNullResult();

            if (null === $billet) {
                return [
                    'codeHttp' => 404,
                    'statut' => 'inconnu',
                    'message' => 'Billet inconnu.',
                    'code' => $codeNettoye,
                ];
            }

            $inscription = $billet->getInscription();
            $titreEvenement = $inscription?->getEvenement()->getTitle() ?? '';
            $emailParticipant = $inscription?->getUtilisateur()->getEmail() ?? '';

            if (null !== $billet->getUtiliseLe()) {
                return [
                    'codeHttp' => 409,
                    'statut' => 'deja_utilise',
                    'message' => 'Ce billet a déjà été utilisé.',
                    'code' => $codeNettoye,
                    'utiliseLe' => $billet->getUtiliseLe()->format(\DateTimeInterface::ATOM),
                    'evenement' => $titreEvenement,
                    'participant' => $emailParticipant,
                ];
            }

            $horodatage = $dateScan ?? new \DateTimeImmutable();
            $billet->setUtiliseLe($horodatage);

            return [
                'codeHttp' => 200,
                'statut' => 'valide',
                'message' => 'Billet valide. Accès autorisé.',
                'code' => $codeNettoye,
                'utiliseLe' => $horodatage->format(\DateTimeInterface::ATOM),
                'evenement' => $titreEvenement,
                'participant' => $emailParticipant,
            ];
        });
    }
}
