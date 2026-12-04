<?php

namespace App\Command;

use App\Repository\InscriptionRepository;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Attribute\Option;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Output\OutputInterface;

/**
 * Libère les places des inscriptions restées en attente de paiement au-delà du délai fixé.
 * Conçue pour être exécutée périodiquement (ex. cron toutes les 5 minutes).
 */
#[AsCommand(
    name: 'app:inscriptions:expirer',
    description: 'Supprime les inscriptions en attente de paiement expirées et libère leurs places',
)]
final class ExpirerInscriptionsEnAttenteCommand
{
    public function __construct(
        private readonly InscriptionRepository $depotInscription,
    ) {
    }

    public function __invoke(
        OutputInterface $sortie,
        #[Option(description: 'Délai en minutes avant expiration (35 min par défaut : 30 min Stripe + 5 min de marge)')]
        int $delaiMinutes = 35,
    ): int {
        if ($delaiMinutes < 1) {
            $sortie->writeln('<error>Le délai doit être d\'au moins 1 minute.</error>');

            return Command::FAILURE;
        }

        $dateLimite = new \DateTimeImmutable(sprintf('-%d minutes', $delaiMinutes));
        $nombreSupprimees = $this->depotInscription->supprimerEnAttenteExpirees($dateLimite);

        $sortie->writeln(sprintf(
            '%d inscription(s) en attente expirée(s) supprimée(s) (antérieures à %s).',
            $nombreSupprimees,
            $dateLimite->format('Y-m-d H:i:s'),
        ));

        return Command::SUCCESS;
    }
}
