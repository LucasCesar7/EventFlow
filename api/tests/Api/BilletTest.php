<?php

namespace App\Tests\Api;

use App\Entity\Event;
use App\Entity\Inscription;
use App\Enum\StatutInscription;
use App\Message\GenererBillet;
use App\MessageHandler\GenererBilletHandler;
use Symfony\Component\Messenger\Transport\InMemory\InMemoryTransport;
use Symfony\Component\Mime\Email;

final class BilletTest extends ApiTestCase
{
    private function creerEvenementGratuit(string $titre = 'Atelier vélo'): Event
    {
        $evenement = (new Event())
            ->setTitle($titre)
            ->setLocation('Parking IUT')
            ->setCapacity(10)
            ->setPrixCentimes(0)
            ->setStartsAt(new \DateTimeImmutable('+1 week'));

        $this->em->persist($evenement);
        $this->em->flush();

        return $evenement;
    }

    public function testConfirmationInscriptionDeposeUnMessageDansAsync(): void
    {
        $this->createUser('alice@eventflow.test');
        $evenement = $this->creerEvenementGratuit();

        /** @var InMemoryTransport $transportAsync */
        $transportAsync = self::getContainer()->get('messenger.transport.async');
        $transportAsync->reset();

        $client = $this->createAuthenticatedClient('alice@eventflow.test');
        $reponse = $client->request('POST', '/api/events/'.$evenement->getId().'/inscriptions', [
            'headers' => ['Content-Type' => 'application/ld+json'],
            'body' => '{}',
        ]);

        $this->assertResponseStatusCodeSame(201);
        $inscriptionId = $reponse->toArray()['id'];

        $enveloppes = $transportAsync->getSent();
        $this->assertCount(1, $enveloppes);

        $message = $enveloppes[0]->getMessage();
        $this->assertInstanceOf(GenererBillet::class, $message);
        $this->assertSame($inscriptionId, $message->inscriptionId);
    }

    public function testHandlerGenerePdfEnvoieMailAvecPieceJointeEtEstIdempotent(): void
    {
        $utilisateur = $this->createUser('alice@eventflow.test');
        $evenement = $this->creerEvenementGratuit('Soirée jeux');
        $inscription = new Inscription($utilisateur, $evenement, StatutInscription::CONFIRMEE);

        $this->em->persist($inscription);
        $this->em->flush();
        $inscriptionId = (int) $inscription->getId();

        /** @var GenererBilletHandler $handler */
        $handler = self::getContainer()->get(GenererBilletHandler::class);

        // Premier appel : crée le billet, génère le PDF et met le mail en file
        $handler(new GenererBillet($inscriptionId));

        $this->em->clear();
        $inscriptionRechargee = $this->em->find(Inscription::class, $inscriptionId);
        $billet = $inscriptionRechargee?->getBillet();
        $this->assertNotNull($billet);
        $this->assertNotEmpty($billet->getCode());
        $this->assertNotNull($billet->getMailEnvoyeLe());
        $codeInitial = $billet->getCode();

        // Vérification du mail mis en file (SendEmailMessage est routé vers async)
        $this->assertQueuedEmailCount(1);
        $email = $this->getMailerMessage();
        $this->assertInstanceOf(Email::class, $email);
        $this->assertEmailAttachmentCount($email, 1);

        $pieceJointe = $email->getAttachments()[0];
        $contenuPdf = $pieceJointe->getBody();
        $this->assertNotEmpty($contenuPdf);
        $this->assertStringStartsWith('%PDF-', $contenuPdf);

        // Deuxième appel (idempotence) : même UUID, aucun deuxième mail envoyé
        $handler(new GenererBillet($inscriptionId));

        $this->em->clear();
        $billetApres = $this->em->find(Inscription::class, $inscriptionId)?->getBillet();
        $this->assertSame($codeInitial, $billetApres?->getCode());
        $this->assertQueuedEmailCount(1);
    }

    public function testTelechargementBilletReserveAuProprietaire(): void
    {
        $this->createUser('alice@eventflow.test');
        $this->createUser('bob@eventflow.test');
        $evenement = $this->creerEvenementGratuit();

        $clientAlice = $this->createAuthenticatedClient('alice@eventflow.test');
        $inscriptionId = $clientAlice->request('POST', '/api/events/'.$evenement->getId().'/inscriptions', [
            'headers' => ['Content-Type' => 'application/ld+json'],
            'body' => '{}',
        ])->toArray()['id'];

        // Alice peut télécharger son billet PDF
        $reponseAlice = $clientAlice->request('GET', '/api/inscriptions/'.$inscriptionId.'/billet');
        $this->assertSame(200, $reponseAlice->getStatusCode());
        $this->assertStringContainsString('application/pdf', $reponseAlice->getHeaders()['content-type'][0]);
        $this->assertStringStartsWith('%PDF-', $reponseAlice->getContent());

        // Bob ne peut pas télécharger le billet d'Alice (403)
        $clientBob = $this->createAuthenticatedClient('bob@eventflow.test');
        $reponseBob = $clientBob->request('GET', '/api/inscriptions/'.$inscriptionId.'/billet');
        $this->assertSame(403, $reponseBob->getStatusCode());
    }
}
