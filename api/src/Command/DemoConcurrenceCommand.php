<?php

namespace App\Command;

use App\Entity\Event;
use App\Entity\User;
use App\Repository\InscriptionRepository;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Attribute\Option;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Output\OutputInterface;
use Symfony\Component\PasswordHasher\Hasher\UserPasswordHasherInterface;

/**
 * Démontre la gestion de la concurrence (Ticket 1) :
 * lance N requêtes HTTP POST simultanées sur l'événement de jauge 3 (« Atelier réparation vélo »)
 * et vérifie qu'exactement 3 inscriptions réussissent (201) et N-3 sont refusées (409).
 */
#[AsCommand(
    name: 'app:demo:concurrence',
    description: 'Lance N inscriptions simultanées sur « Atelier réparation vélo » (jauge 3) et vérifie le résultat',
)]
final class DemoConcurrenceCommand
{
    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly UserPasswordHasherInterface $hasher,
        private readonly InscriptionRepository $inscriptionRepository,
    ) {
    }

    public function __invoke(
        OutputInterface $output,
        #[Option(description: 'Nombre de requêtes simultanées à envoyer')]
        int $requetes = 10,
        #[Option(description: 'URL de base de l’API')]
        string $url = 'http://localhost:8000',
        #[Option(description: 'Conserver les utilisateurs temporaires après le test')]
        bool $keep = false,
    ): int {
        $event = $this->em->getRepository(Event::class)->findOneBy(['title' => 'Atelier réparation vélo']);
        if (null === $event) {
            $output->writeln('<error>Événement « Atelier réparation vélo » introuvable. Lancez d’abord php bin/console app:seed.</error>');

            return Command::FAILURE;
        }

        $dejaInscrits = $this->inscriptionRepository->compterActivesPourEvenement($event);
        $placesDisponibles = max(0, $event->getCapacity() - $dejaInscrits);

        $output->writeln(sprintf(
            'Événement #%d « %s » : jauge %d, déjà inscrits %d, places disponibles %d.',
            $event->getId(),
            $event->getTitle(),
            $event->getCapacity(),
            $dejaInscrits,
            $placesDisponibles,
        ));

        // 1. Création de N utilisateurs temporaires + récupération de leurs JWT
        $runId = bin2hex(random_bytes(4));
        /** @var list<User> $tempUsers */
        $tempUsers = [];
        for ($i = 1; $i <= $requetes; ++$i) {
            $email = sprintf('concurrence-%s-%d@eventflow.test', $runId, $i);
            $user = new User($email);
            $user->setPassword($this->hasher->hashPassword($user, 'password'));
            $this->em->persist($user);
            $tempUsers[] = $user;
        }
        $this->em->flush();

        $tokens = [];
        foreach ($tempUsers as $user) {
            $ch = curl_init($url.'/api/login');
            curl_setopt_array($ch, [
                \CURLOPT_POST => true,
                \CURLOPT_RETURNTRANSFER => true,
                \CURLOPT_HTTPHEADER => ['Content-Type: application/json'],
                \CURLOPT_POSTFIELDS => json_encode(['email' => $user->getEmail(), 'password' => 'password'], \JSON_THROW_ON_ERROR),
            ]);
            $body = (string) curl_exec($ch);
            $code = (int) curl_getinfo($ch, \CURLINFO_HTTP_CODE);
            curl_close($ch);

            if (200 !== $code) {
                $output->writeln(sprintf('<error>Échec login pour %s (HTTP %d)</error>', $user->getEmail(), $code));
                $this->cleanup($tempUsers, $keep);

                return Command::FAILURE;
            }
            $data = json_decode($body, true, 512, \JSON_THROW_ON_ERROR);
            $tokens[] = (string) $data['token'];
        }

        // 2. Tir simultané de N requêtes POST /api/events/{id}/inscriptions via curl_multi
        $output->writeln(sprintf('Envoi simultané de %d requêtes POST /api/events/%d/inscriptions…', $requetes, $event->getId()));

        $multiHandle = curl_multi_init();
        $handles = [];
        $endpoint = sprintf('%s/api/events/%d/inscriptions', rtrim($url, '/'), $event->getId());

        foreach ($tokens as $token) {
            $ch = curl_init($endpoint);
            curl_setopt_array($ch, [
                \CURLOPT_POST => true,
                \CURLOPT_RETURNTRANSFER => true,
                \CURLOPT_HTTPHEADER => [
                    'Content-Type: application/ld+json',
                    'Authorization: Bearer '.$token,
                ],
                \CURLOPT_POSTFIELDS => '{}',
            ]);
            curl_multi_add_handle($multiHandle, $ch);
            $handles[] = $ch;
        }

        do {
            $status = curl_multi_exec($multiHandle, $active);
            if ($active > 0) {
                curl_multi_select($multiHandle);
            }
        } while ($active > 0 && \CURLM_OK === $status);

        $codes = [];
        foreach ($handles as $ch) {
            $code = (int) curl_getinfo($ch, \CURLINFO_HTTP_CODE);
            $codes[$code] = ($codes[$code] ?? 0) + 1;
            curl_multi_remove_handle($multiHandle, $ch);
            curl_close($ch);
        }
        curl_multi_close($multiHandle);

        ksort($codes);
        foreach ($codes as $httpCode => $count) {
            $output->writeln(sprintf('  HTTP %d : %d réponse(s)', $httpCode, $count));
        }

        // 3. Vérification en base
        $this->em->clear();
        $eventReloaded = $this->em->find(Event::class, $event->getId());
        $totalApres = $this->inscriptionRepository->compterActivesPourEvenement($eventReloaded);

        $succes = $codes[201] ?? 0;
        $refus = $codes[409] ?? 0;

        $output->writeln(sprintf(
            'Total inscrits en base : %d / %d (attendu : %d succès, %d refus 409).',
            $totalApres,
            $event->getCapacity(),
            $placesDisponibles,
            max(0, $requetes - $placesDisponibles),
        ));

        $this->cleanup($tempUsers, $keep);

        if ($succes === $placesDisponibles && $totalApres <= $event->getCapacity() && ($succes + $refus) === $requetes) {
            $output->writeln('<info>OK : aucune surréservation malgré les requêtes simultanées !</info>');

            return Command::SUCCESS;
        }

        $output->writeln('<error>ÉCHEC : incohérence détectée sous concurrence.</error>');

        return Command::FAILURE;
    }

    /**
     * @param list<User> $tempUsers
     */
    private function cleanup(array $tempUsers, bool $keep): void
    {
        if ($keep) {
            return;
        }

        foreach ($tempUsers as $user) {
            $managed = $this->em->find(User::class, $user->getId());
            if (null !== $managed) {
                $this->em->remove($managed);
            }
        }
        $this->em->flush();
    }
}
