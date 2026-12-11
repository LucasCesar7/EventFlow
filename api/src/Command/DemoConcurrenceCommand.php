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
        private readonly EntityManagerInterface $gestionnaireEntites,
        private readonly UserPasswordHasherInterface $hacheurMotDePasse,
        private readonly InscriptionRepository $depotInscription,
    ) {
    }

    public function __invoke(
        OutputInterface $sortie,
        #[Option(description: 'Nombre de requêtes simultanées à envoyer')]
        int $requetes = 10,
        #[Option(description: 'URL de base de l’API')]
        string $url = 'http://localhost:8000',
        #[Option(description: 'Conserver les utilisateurs temporaires après le test')]
        bool $conserver = false,
    ): int {
        $evenement = $this->gestionnaireEntites->getRepository(Event::class)->findOneBy(['title' => 'Atelier réparation vélo']);
        if (null === $evenement) {
            $sortie->writeln('<error>Événement « Atelier réparation vélo » introuvable. Lancez d’abord php bin/console app:seed.</error>');

            return Command::FAILURE;
        }

        $dejaInscrits = $this->depotInscription->compterActivesPourEvenement($evenement);
        $placesDisponibles = max(0, $evenement->getCapacity() - $dejaInscrits);

        $sortie->writeln(sprintf(
            'Événement #%d « %s » : jauge %d, déjà inscrits %d, places disponibles %d.',
            $evenement->getId(),
            $evenement->getTitle(),
            $evenement->getCapacity(),
            $dejaInscrits,
            $placesDisponibles,
        ));

        // 1. Création de N utilisateurs temporaires et récupération de leurs jetons JWT
        $identifiantExecution = bin2hex(random_bytes(4));
        /** @var list<User> $utilisateursTemporaires */
        $utilisateursTemporaires = [];
        for ($i = 1; $i <= $requetes; ++$i) {
            $email = sprintf('concurrence-%s-%d@eventflow.test', $identifiantExecution, $i);
            $utilisateur = new User($email);
            $utilisateur->setPassword($this->hacheurMotDePasse->hashPassword($utilisateur, 'password'));
            $this->gestionnaireEntites->persist($utilisateur);
            $utilisateursTemporaires[] = $utilisateur;
        }
        $this->gestionnaireEntites->flush();

        $jetons = [];
        foreach ($utilisateursTemporaires as $utilisateur) {
            $requeteCurl = curl_init($url.'/api/login');
            curl_setopt_array($requeteCurl, [
                \CURLOPT_POST => true,
                \CURLOPT_RETURNTRANSFER => true,
                \CURLOPT_HTTPHEADER => ['Content-Type: application/json'],
                \CURLOPT_POSTFIELDS => json_encode(['email' => $utilisateur->getEmail(), 'password' => 'password'], \JSON_THROW_ON_ERROR),
            ]);
            $corps = (string) curl_exec($requeteCurl);
            $codeHttp = (int) curl_getinfo($requeteCurl, \CURLINFO_HTTP_CODE);
            curl_close($requeteCurl);

            if (200 !== $codeHttp) {
                $sortie->writeln(sprintf('<error>Échec de connexion pour %s (HTTP %d)</error>', $utilisateur->getEmail(), $codeHttp));
                $this->nettoyer($utilisateursTemporaires, $conserver);

                return Command::FAILURE;
            }
            $donnees = json_decode($corps, true, 512, \JSON_THROW_ON_ERROR);
            $jetons[] = (string) $donnees['token'];
        }

        // 2. Tir simultané de N requêtes POST /api/events/{id}/inscriptions via curl_multi
        $sortie->writeln(sprintf('Envoi simultané de %d requêtes POST /api/events/%d/inscriptions…', $requetes, $evenement->getId()));

        $gestionnaireMulti = curl_multi_init();
        $requetesCurl = [];
        $pointEntree = sprintf('%s/api/events/%d/inscriptions', rtrim($url, '/'), $evenement->getId());

        foreach ($jetons as $jeton) {
            $requeteCurl = curl_init($pointEntree);
            curl_setopt_array($requeteCurl, [
                \CURLOPT_POST => true,
                \CURLOPT_RETURNTRANSFER => true,
                \CURLOPT_HTTPHEADER => [
                    'Content-Type: application/ld+json',
                    'Authorization: Bearer '.$jeton,
                ],
                \CURLOPT_POSTFIELDS => '{}',
            ]);
            curl_multi_add_handle($gestionnaireMulti, $requeteCurl);
            $requetesCurl[] = $requeteCurl;
        }

        do {
            $statutMulti = curl_multi_exec($gestionnaireMulti, $actives);
            if ($actives > 0) {
                curl_multi_select($gestionnaireMulti);
            }
        } while ($actives > 0 && \CURLM_OK === $statutMulti);

        $codesHttp = [];
        foreach ($requetesCurl as $requeteCurl) {
            $codeHttp = (int) curl_getinfo($requeteCurl, \CURLINFO_HTTP_CODE);
            $codesHttp[$codeHttp] = ($codesHttp[$codeHttp] ?? 0) + 1;
            curl_multi_remove_handle($gestionnaireMulti, $requeteCurl);
            curl_close($requeteCurl);
        }
        curl_multi_close($gestionnaireMulti);

        ksort($codesHttp);
        foreach ($codesHttp as $codeHttp => $nombre) {
            $sortie->writeln(sprintf('  HTTP %d : %d réponse(s)', $codeHttp, $nombre));
        }

        // 3. Vérification en base de données
        $this->gestionnaireEntites->clear();
        $evenementRecharge = $this->gestionnaireEntites->find(Event::class, $evenement->getId());
        $totalApres = $this->depotInscription->compterActivesPourEvenement($evenementRecharge);

        $succes = $codesHttp[201] ?? 0;
        $refus = $codesHttp[409] ?? 0;

        $sortie->writeln(sprintf(
            'Total inscrits en base : %d / %d (attendu : %d succès, %d refus 409).',
            $totalApres,
            $evenement->getCapacity(),
            $placesDisponibles,
            max(0, $requetes - $placesDisponibles),
        ));

        $this->nettoyer($utilisateursTemporaires, $conserver);

        if ($succes === $placesDisponibles && $totalApres <= $evenement->getCapacity() && ($succes + $refus) === $requetes) {
            $sortie->writeln('<info>OK : aucune surréservation malgré les requêtes simultanées !</info>');

            return Command::SUCCESS;
        }

        $sortie->writeln('<error>ÉCHEC : incohérence détectée sous concurrence.</error>');

        return Command::FAILURE;
    }

    /**
     * Supprime les utilisateurs temporaires (et leurs inscriptions par cascade).
     *
     * @param list<User> $utilisateursTemporaires
     */
    private function nettoyer(array $utilisateursTemporaires, bool $conserver): void
    {
        if ($conserver) {
            return;
        }

        foreach ($utilisateursTemporaires as $utilisateur) {
            $utilisateurGere = $this->gestionnaireEntites->find(User::class, $utilisateur->getId());
            if (null !== $utilisateurGere) {
                $this->gestionnaireEntites->remove($utilisateurGere);
            }
        }
        $this->gestionnaireEntites->flush();
    }
}
