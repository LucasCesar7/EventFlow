<?php

namespace App\Tests\Api;

use App\Entity\Billet;
use App\Entity\Event;
use App\Entity\Inscription;
use App\Enum\StatutInscription;

final class ValidationBilletTest extends ApiTestCase
{
    private function creerBilletPourAlice(): Billet
    {
        $alice = $this->createUser('alice@eventflow.test');
        $evenement = (new Event())
            ->setTitle('Concert étudiant')
            ->setLocation('Amphi A')
            ->setCapacity(100)
            ->setPrixCentimes(1500)
            ->setStartsAt(new \DateTimeImmutable('+1 week'));

        $inscription = new Inscription($alice, $evenement, StatutInscription::PAYEE);
        $billet = new Billet($inscription);

        $this->em->persist($evenement);
        $this->em->persist($inscription);
        $this->em->persist($billet);
        $this->em->flush();

        return $billet;
    }

    public function testSimpleMembreNePeutPasValiderUnBillet(): void
    {
        $billet = $this->creerBilletPourAlice();

        $clientMembre = $this->createAuthenticatedClient('alice@eventflow.test');
        $clientMembre->request('POST', '/api/billets/'.$billet->getCode().'/valider');

        $this->assertResponseStatusCodeSame(403);
    }

    public function testScannerValideUnBilletUneSeuleFoisPuisRepondDejaUtilise(): void
    {
        $billet = $this->creerBilletPourAlice();
        $this->createUser('scanner@eventflow.test', 'password', ['ROLE_SCANNER']);

        $clientScanner = $this->createAuthenticatedClient('scanner@eventflow.test');

        // Premier scan -> 200 valide
        $premierScan = $clientScanner->request('POST', '/api/billets/'.$billet->getCode().'/valider');
        $this->assertSame(200, $premierScan->getStatusCode());
        $donnees1 = $premierScan->toArray();
        $this->assertSame('valide', $donnees1['statut']);
        $this->assertSame('Concert étudiant', $donnees1['evenement']);
        $this->assertSame('alice@eventflow.test', $donnees1['participant']);
        $this->assertNotEmpty($donnees1['utiliseLe']);

        // Deuxième scan -> 409 deja_utilise avec la même heure du premier scan
        $deuxiemeScan = $clientScanner->request('POST', '/api/billets/'.$billet->getCode().'/valider');
        $this->assertSame(409, $deuxiemeScan->getStatusCode());
        $donnees2 = $deuxiemeScan->toArray(false);
        $this->assertSame('deja_utilise', $donnees2['statut']);
        $this->assertSame($donnees1['utiliseLe'], $donnees2['utiliseLe']);
    }

    public function testAdminPeutAussiValiderEtBilletInconnuRenvoie404(): void
    {
        $this->createUser('admin@eventflow.test', 'password', ['ROLE_ADMIN']);
        $clientAdmin = $this->createAuthenticatedClient('admin@eventflow.test');

        $reponse = $clientAdmin->request('POST', '/api/billets/code-inexistant-000/valider');
        $this->assertSame(404, $reponse->getStatusCode());
        $this->assertSame('inconnu', $reponse->toArray(false)['statut']);
    }
}
