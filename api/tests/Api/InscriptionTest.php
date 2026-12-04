<?php

namespace App\Tests\Api;

use App\Entity\Event;

final class InscriptionTest extends ApiTestCase
{
    private function creerEvenement(string $titre, int $jauge, string $date = '+1 week'): Event
    {
        $evenement = (new Event())
            ->setTitle($titre)
            ->setLocation('Salle 101')
            ->setCapacity($jauge)
            ->setStartsAt(new \DateTimeImmutable($date));

        $this->em->persist($evenement);
        $this->em->flush();

        return $evenement;
    }

    public function testUtilisateurPeutSinscrireEtPlacesRestantesDiminuent(): void
    {
        $this->createUser('alice@eventflow.test');
        $evenement = $this->creerEvenement('Atelier vélo', 3);

        $client = $this->createAuthenticatedClient('alice@eventflow.test');
        $reponse = $client->request('POST', '/api/events/'.$evenement->getId().'/inscriptions', [
            'headers' => ['Content-Type' => 'application/ld+json'],
            'body' => '{}',
        ]);

        $this->assertResponseStatusCodeSame(201);
        $donnees = $reponse->toArray();
        $this->assertSame('confirmee', $donnees['statut']);
        $this->assertSame('/api/events/'.$evenement->getId(), $donnees['evenement']);

        $client->request('GET', '/api/events/'.$evenement->getId());
        $this->assertResponseIsSuccessful();
        $this->assertJsonContains(['placesRestantes' => 2]);

        $client->request('GET', '/api/events');
        $this->assertResponseIsSuccessful();
        $this->assertJsonContains([
            'totalItems' => 1,
            'member' => [['id' => $evenement->getId(), 'placesRestantes' => 2]],
        ]);
    }

    public function testInscriptionEnDoublonRefuseeAvecErreurExplicite(): void
    {
        $this->createUser('alice@eventflow.test');
        $evenement = $this->creerEvenement('Soirée jeux', 10);

        $client = $this->createAuthenticatedClient('alice@eventflow.test');
        $client->request('POST', '/api/events/'.$evenement->getId().'/inscriptions', [
            'headers' => ['Content-Type' => 'application/ld+json'],
            'body' => '{}',
        ]);
        $this->assertResponseStatusCodeSame(201);

        $client->request('POST', '/api/events/'.$evenement->getId().'/inscriptions', [
            'headers' => ['Content-Type' => 'application/ld+json'],
            'body' => '{}',
        ]);
        $this->assertResponseStatusCodeSame(409);
        $this->assertJsonContains(['detail' => 'Vous êtes déjà inscrit à cet événement.']);
    }

    public function testInscriptionRefuseeQuandJaugeAtteinte(): void
    {
        $this->createUser('alice@eventflow.test');
        $this->createUser('bob@eventflow.test');
        $this->createUser('charlie@eventflow.test');
        $evenement = $this->creerEvenement('Atelier vélo', 2);

        $this->createAuthenticatedClient('alice@eventflow.test')->request(
            'POST',
            '/api/events/'.$evenement->getId().'/inscriptions',
            ['headers' => ['Content-Type' => 'application/ld+json'], 'body' => '{}'],
        );
        $this->assertResponseStatusCodeSame(201);

        $this->createAuthenticatedClient('bob@eventflow.test')->request(
            'POST',
            '/api/events/'.$evenement->getId().'/inscriptions',
            ['headers' => ['Content-Type' => 'application/ld+json'], 'body' => '{}'],
        );
        $this->assertResponseStatusCodeSame(201);

        $clientCharlie = $this->createAuthenticatedClient('charlie@eventflow.test');
        $clientCharlie->request(
            'POST',
            '/api/events/'.$evenement->getId().'/inscriptions',
            ['headers' => ['Content-Type' => 'application/ld+json'], 'body' => '{}'],
        );
        $this->assertResponseStatusCodeSame(409);
        $this->assertJsonContains(['detail' => 'Cet événement est complet.']);

        $clientCharlie->request('GET', '/api/events/'.$evenement->getId());
        $this->assertResponseIsSuccessful();
        $this->assertJsonContains(['placesRestantes' => 0]);
    }

    public function testUtilisateurNeVoitPasLesInscriptionsDesAutres(): void
    {
        $this->createUser('alice@eventflow.test');
        $this->createUser('bob@eventflow.test');
        $evenement1 = $this->creerEvenement('Concert', 50);
        $evenement2 = $this->creerEvenement('Conférence', 50);

        $clientAlice = $this->createAuthenticatedClient('alice@eventflow.test');
        $clientAlice->request('POST', '/api/events/'.$evenement1->getId().'/inscriptions', [
            'headers' => ['Content-Type' => 'application/ld+json'],
            'body' => '{}',
        ]);
        $this->assertResponseStatusCodeSame(201);

        $clientBob = $this->createAuthenticatedClient('bob@eventflow.test');
        $inscriptionBob = $clientBob->request('POST', '/api/events/'.$evenement2->getId().'/inscriptions', [
            'headers' => ['Content-Type' => 'application/ld+json'],
            'body' => '{}',
        ])->toArray();
        $this->assertResponseStatusCodeSame(201);

        // Alice ne voit que son inscription dans la collection
        $reponseAlice = $clientAlice->request('GET', '/api/inscriptions');
        $this->assertSame(200, $reponseAlice->getStatusCode());
        $donneesAlice = $reponseAlice->toArray();
        $this->assertSame(1, $donneesAlice['totalItems']);
        $this->assertCount(1, $donneesAlice['member']);
        $this->assertSame('/api/events/'.$evenement1->getId(), $donneesAlice['member'][0]['evenement']);

        // Alice ne peut ni consulter ni supprimer l'inscription de Bob
        $reponseConsultationBob = $clientAlice->request('GET', '/api/inscriptions/'.$inscriptionBob['id']);
        $this->assertSame(403, $reponseConsultationBob->getStatusCode());

        $reponseSuppressionBob = $clientAlice->request('DELETE', '/api/inscriptions/'.$inscriptionBob['id']);
        $this->assertSame(403, $reponseSuppressionBob->getStatusCode());
    }

    public function testAnnulationInscriptionLibereUnePlace(): void
    {
        $this->createUser('alice@eventflow.test');
        $this->createUser('bob@eventflow.test');
        $evenement = $this->creerEvenement('Atelier individuel', 1);

        $clientAlice = $this->createAuthenticatedClient('alice@eventflow.test');
        $inscription = $clientAlice->request('POST', '/api/events/'.$evenement->getId().'/inscriptions', [
            'headers' => ['Content-Type' => 'application/ld+json'],
            'body' => '{}',
        ])->toArray();
        $this->assertResponseStatusCodeSame(201);

        $clientAlice->request('DELETE', '/api/inscriptions/'.$inscription['id']);
        $this->assertResponseStatusCodeSame(204);

        $clientBob = $this->createAuthenticatedClient('bob@eventflow.test');
        $clientBob->request('GET', '/api/events/'.$evenement->getId());
        $this->assertResponseIsSuccessful();
        $this->assertJsonContains(['placesRestantes' => 1]);

        $clientBob->request('POST', '/api/events/'.$evenement->getId().'/inscriptions', [
            'headers' => ['Content-Type' => 'application/ld+json'],
            'body' => '{}',
        ]);
        $this->assertResponseStatusCodeSame(201);
    }

    public function testInscriptionEvenementPasseRefusee(): void
    {
        $this->createUser('alice@eventflow.test');
        $evenement = $this->creerEvenement('Événement passé', 10, '-1 day');

        $client = $this->createAuthenticatedClient('alice@eventflow.test');
        $client->request('POST', '/api/events/'.$evenement->getId().'/inscriptions', [
            'headers' => ['Content-Type' => 'application/ld+json'],
            'body' => '{}',
        ]);

        $this->assertResponseStatusCodeSame(422);
        $this->assertJsonContains(['detail' => "Impossible de s'inscrire à un événement passé."]);
    }
}
