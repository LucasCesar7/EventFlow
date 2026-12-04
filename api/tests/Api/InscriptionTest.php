<?php

namespace App\Tests\Api;

use App\Entity\Event;

final class InscriptionTest extends ApiTestCase
{
    private function createEvent(string $title, int $capacity, string $when = '+1 week'): Event
    {
        $event = (new Event())
            ->setTitle($title)
            ->setLocation('Salle 101')
            ->setCapacity($capacity)
            ->setStartsAt(new \DateTimeImmutable($when));

        $this->em->persist($event);
        $this->em->flush();

        return $event;
    }

    public function testUtilisateurPeutSinscrireEtPlacesRestantesDiminuent(): void
    {
        $this->createUser('alice@eventflow.test');
        $event = $this->createEvent('Atelier vélo', 3);

        $client = $this->createAuthenticatedClient('alice@eventflow.test');
        $response = $client->request('POST', '/api/events/'.$event->getId().'/inscriptions', [
            'headers' => ['Content-Type' => 'application/ld+json'],
            'body' => '{}',
        ]);

        $this->assertResponseStatusCodeSame(201);
        $data = $response->toArray();
        $this->assertSame('confirmee', $data['statut']);
        $this->assertSame('/api/events/'.$event->getId(), $data['evenement']);

        $client->request('GET', '/api/events/'.$event->getId());
        $this->assertResponseIsSuccessful();
        $this->assertJsonContains(['placesRestantes' => 2]);

        $client->request('GET', '/api/events');
        $this->assertResponseIsSuccessful();
        $this->assertJsonContains([
            'totalItems' => 1,
            'member' => [['id' => $event->getId(), 'placesRestantes' => 2]],
        ]);
    }

    public function testInscriptionEnDoublonRefuseeAvecErreurExplicite(): void
    {
        $this->createUser('alice@eventflow.test');
        $event = $this->createEvent('Soirée jeux', 10);

        $client = $this->createAuthenticatedClient('alice@eventflow.test');
        $client->request('POST', '/api/events/'.$event->getId().'/inscriptions', [
            'headers' => ['Content-Type' => 'application/ld+json'],
            'body' => '{}',
        ]);
        $this->assertResponseStatusCodeSame(201);

        $client->request('POST', '/api/events/'.$event->getId().'/inscriptions', [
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
        $event = $this->createEvent('Atelier vélo', 2);

        $this->createAuthenticatedClient('alice@eventflow.test')->request(
            'POST',
            '/api/events/'.$event->getId().'/inscriptions',
            ['headers' => ['Content-Type' => 'application/ld+json'], 'body' => '{}'],
        );
        $this->assertResponseStatusCodeSame(201);

        $this->createAuthenticatedClient('bob@eventflow.test')->request(
            'POST',
            '/api/events/'.$event->getId().'/inscriptions',
            ['headers' => ['Content-Type' => 'application/ld+json'], 'body' => '{}'],
        );
        $this->assertResponseStatusCodeSame(201);

        $charlieClient = $this->createAuthenticatedClient('charlie@eventflow.test');
        $charlieClient->request(
            'POST',
            '/api/events/'.$event->getId().'/inscriptions',
            ['headers' => ['Content-Type' => 'application/ld+json'], 'body' => '{}'],
        );
        $this->assertResponseStatusCodeSame(409);
        $this->assertJsonContains(['detail' => 'Cet événement est complet.']);

        $charlieClient->request('GET', '/api/events/'.$event->getId());
        $this->assertResponseIsSuccessful();
        $this->assertJsonContains(['placesRestantes' => 0]);
    }

    public function testUtilisateurNeVoitPasLesInscriptionsDesAutres(): void
    {
        $this->createUser('alice@eventflow.test');
        $this->createUser('bob@eventflow.test');
        $event1 = $this->createEvent('Concert', 50);
        $event2 = $this->createEvent('Conférence', 50);

        $aliceClient = $this->createAuthenticatedClient('alice@eventflow.test');
        $aliceClient->request('POST', '/api/events/'.$event1->getId().'/inscriptions', [
            'headers' => ['Content-Type' => 'application/ld+json'],
            'body' => '{}',
        ]);
        $this->assertResponseStatusCodeSame(201);

        $bobClient = $this->createAuthenticatedClient('bob@eventflow.test');
        $bobInscription = $bobClient->request('POST', '/api/events/'.$event2->getId().'/inscriptions', [
            'headers' => ['Content-Type' => 'application/ld+json'],
            'body' => '{}',
        ])->toArray();
        $this->assertResponseStatusCodeSame(201);

        // Alice ne voit que son inscription dans la collection
        $aliceResponse = $aliceClient->request('GET', '/api/inscriptions');
        $this->assertSame(200, $aliceResponse->getStatusCode());
        $aliceData = $aliceResponse->toArray();
        $this->assertSame(1, $aliceData['totalItems']);
        $this->assertCount(1, $aliceData['member']);
        $this->assertSame('/api/events/'.$event1->getId(), $aliceData['member'][0]['evenement']);

        // Alice ne peut ni consulter ni supprimer l'inscription de Bob
        $getBobResponse = $aliceClient->request('GET', '/api/inscriptions/'.$bobInscription['id']);
        $this->assertSame(403, $getBobResponse->getStatusCode());

        $deleteBobResponse = $aliceClient->request('DELETE', '/api/inscriptions/'.$bobInscription['id']);
        $this->assertSame(403, $deleteBobResponse->getStatusCode());
    }

    public function testAnnulationInscriptionLibereUnePlace(): void
    {
        $this->createUser('alice@eventflow.test');
        $this->createUser('bob@eventflow.test');
        $event = $this->createEvent('Atelier individuel', 1);

        $aliceClient = $this->createAuthenticatedClient('alice@eventflow.test');
        $inscription = $aliceClient->request('POST', '/api/events/'.$event->getId().'/inscriptions', [
            'headers' => ['Content-Type' => 'application/ld+json'],
            'body' => '{}',
        ])->toArray();
        $this->assertResponseStatusCodeSame(201);

        $aliceClient->request('DELETE', '/api/inscriptions/'.$inscription['id']);
        $this->assertResponseStatusCodeSame(204);

        $bobClient = $this->createAuthenticatedClient('bob@eventflow.test');
        $bobClient->request('GET', '/api/events/'.$event->getId());
        $this->assertResponseIsSuccessful();
        $this->assertJsonContains(['placesRestantes' => 1]);

        $bobClient->request('POST', '/api/events/'.$event->getId().'/inscriptions', [
            'headers' => ['Content-Type' => 'application/ld+json'],
            'body' => '{}',
        ]);
        $this->assertResponseStatusCodeSame(201);
    }

    public function testInscriptionEvenementPasseRefusee(): void
    {
        $this->createUser('alice@eventflow.test');
        $event = $this->createEvent('Événement passé', 10, '-1 day');

        $client = $this->createAuthenticatedClient('alice@eventflow.test');
        $client->request('POST', '/api/events/'.$event->getId().'/inscriptions', [
            'headers' => ['Content-Type' => 'application/ld+json'],
            'body' => '{}',
        ]);

        $this->assertResponseStatusCodeSame(422);
        $this->assertJsonContains(['detail' => "Impossible de s'inscrire à un événement passé."]);
    }
}
