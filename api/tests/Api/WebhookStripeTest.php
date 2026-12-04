<?php

namespace App\Tests\Api;

use App\Entity\Event;
use App\Entity\Inscription;
use App\Enum\StatutInscription;

final class WebhookStripeTest extends ApiTestCase
{
    private const SECRET_TEST = 'whsec_test_secret_phpunit';

    private function signerContenu(string $contenuJson, string $secret = self::SECRET_TEST): string
    {
        $horodatage = time();
        $signature = hash_hmac('sha256', $horodatage.'.'.$contenuJson, $secret);

        return sprintf('t=%d,v1=%s', $horodatage, $signature);
    }

    private function creerInscriptionEnAttente(string $sessionId = 'cs_test_123'): Inscription
    {
        $utilisateur = $this->createUser('alice@eventflow.test');
        $evenement = (new Event())
            ->setTitle('Concert payant')
            ->setLocation('Amphi A')
            ->setCapacity(50)
            ->setPrixCentimes(1500)
            ->setStartsAt(new \DateTimeImmutable('+2 weeks'));

        $inscription = (new Inscription($utilisateur, $evenement, StatutInscription::EN_ATTENTE_PAIEMENT))
            ->setSessionPaiementId($sessionId);

        $this->em->persist($evenement);
        $this->em->persist($inscription);
        $this->em->flush();

        return $inscription;
    }

    public function testWebhookSignatureInvalideRenvoie400(): void
    {
        $contenuJson = json_encode([
            'id' => 'evt_test_invalide',
            'type' => 'checkout.session.completed',
            'data' => ['object' => ['id' => 'cs_test_123']],
        ], \JSON_THROW_ON_ERROR);

        static::createClient()->request('POST', '/api/webhooks/stripe', [
            'headers' => [
                'Content-Type' => 'application/json',
                'Stripe-Signature' => 't='.time().',v1=signature_forgee',
            ],
            'body' => $contenuJson,
        ]);

        $this->assertResponseStatusCodeSame(400);
    }

    public function testWebhookValidePasseInscriptionEnPayeeEtEstIdempotent(): void
    {
        $inscription = $this->creerInscriptionEnAttente('cs_test_valide');
        $inscriptionId = $inscription->getId();

        $contenuJson = json_encode([
            'id' => 'evt_test_paiement_001',
            'type' => 'checkout.session.completed',
            'data' => [
                'object' => [
                    'id' => 'cs_test_valide',
                    'metadata' => [
                        'inscription_id' => (string) $inscriptionId,
                    ],
                ],
            ],
        ], \JSON_THROW_ON_ERROR);

        $client = static::createClient();
        $enteteSignature = $this->signerContenu($contenuJson);

        // Premier appel (sans JWT) -> traité et inscription passée à "payee"
        $client->request('POST', '/api/webhooks/stripe', [
            'headers' => [
                'Content-Type' => 'application/json',
                'Stripe-Signature' => $enteteSignature,
            ],
            'body' => $contenuJson,
        ]);

        $this->assertResponseIsSuccessful();
        $this->assertJsonContains(['statut' => 'traite']);

        $this->em->clear();
        $inscriptionRechargee = $this->em->find(Inscription::class, $inscriptionId);
        $this->assertNotNull($inscriptionRechargee);
        $this->assertSame(StatutInscription::PAYEE, $inscriptionRechargee->getStatut());

        // Deuxième appel avec le même événement Stripe -> idempotent ("deja_traite")
        $client->request('POST', '/api/webhooks/stripe', [
            'headers' => [
                'Content-Type' => 'application/json',
                'Stripe-Signature' => $enteteSignature,
            ],
            'body' => $contenuJson,
        ]);

        $this->assertResponseIsSuccessful();
        $this->assertJsonContains(['statut' => 'deja_traite']);
    }

    public function testWebhookSessionExpireeLibereLaPlace(): void
    {
        $inscription = $this->creerInscriptionEnAttente('cs_test_expire');
        $inscriptionId = $inscription->getId();

        $contenuJson = json_encode([
            'id' => 'evt_test_expiration_001',
            'type' => 'checkout.session.expired',
            'data' => [
                'object' => [
                    'id' => 'cs_test_expire',
                    'metadata' => [
                        'inscription_id' => (string) $inscriptionId,
                    ],
                ],
            ],
        ], \JSON_THROW_ON_ERROR);

        static::createClient()->request('POST', '/api/webhooks/stripe', [
            'headers' => [
                'Content-Type' => 'application/json',
                'Stripe-Signature' => $this->signerContenu($contenuJson),
            ],
            'body' => $contenuJson,
        ]);

        $this->assertResponseIsSuccessful();
        $this->assertJsonContains(['statut' => 'traite']);

        $this->em->clear();
        $this->assertNull($this->em->find(Inscription::class, $inscriptionId));
    }
}
