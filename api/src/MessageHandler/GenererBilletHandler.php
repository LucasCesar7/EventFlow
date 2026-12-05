<?php

namespace App\MessageHandler;

use App\Entity\Billet;
use App\Enum\StatutInscription;
use App\Message\GenererBillet;
use App\Repository\InscriptionRepository;
use App\Service\GenerateurBilletPdf;
use Doctrine\DBAL\Exception\UniqueConstraintViolationException;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\Mailer\MailerInterface;
use Symfony\Component\Messenger\Attribute\AsMessageHandler;
use Symfony\Component\Mime\Email;

/**
 * Traite le message GenererBillet côté worker :
 * crée le billet (idempotent), génère le PDF avec QR code et l'envoie en pièce jointe par mail.
 */
#[AsMessageHandler]
final readonly class GenererBilletHandler
{
    public function __construct(
        private EntityManagerInterface $gestionnaireEntites,
        private InscriptionRepository $depotInscription,
        private GenerateurBilletPdf $generateurBilletPdf,
        private MailerInterface $serviceMail,
    ) {
    }

    public function __invoke(GenererBillet $message): void
    {
        $inscription = $this->depotInscription->find($message->inscriptionId);
        if (null === $inscription) {
            return;
        }

        // On ne génère de billet que pour une inscription confirmée (gratuite) ou payée
        if (!\in_array($inscription->getStatut(), [StatutInscription::CONFIRMEE, StatutInscription::PAYEE], true)) {
            return;
        }

        // 1. Création idempotente du billet (un seul UUID par inscription)
        $billet = $inscription->getBillet();
        if (null === $billet) {
            $billet = new Billet($inscription);
            $this->gestionnaireEntites->persist($billet);

            try {
                $this->gestionnaireEntites->flush();
            } catch (UniqueConstraintViolationException) {
                $this->gestionnaireEntites->clear();
                $inscription = $this->depotInscription->find($message->inscriptionId);
                $billet = $inscription?->getBillet();
                if (null === $billet) {
                    return;
                }
            }
        }

        // 2. Anti-doublon d'envoi : si le mail est déjà parti, on ne renvoie rien
        if (null !== $billet->getMailEnvoyeLe()) {
            return;
        }

        // 3. Génération du PDF et envoi par mail en pièce jointe
        $contenuPdf = $this->generateurBilletPdf->generer($billet);
        $evenement = $inscription->getEvenement();
        $utilisateur = $inscription->getUtilisateur();

        $email = (new Email())
            ->from('noreply@eventflow.test')
            ->to($utilisateur->getEmail())
            ->subject('Votre billet EventFlow : '.$evenement->getTitle())
            ->text(sprintf(
                "Bonjour,\n\nVotre inscription à « %s » (%s, %s) est confirmée.\nVous trouverez votre billet PDF avec QR code en pièce jointe.\n\nIdentifiant du billet : %s\n",
                $evenement->getTitle(),
                $evenement->getStartsAt()?->format('d/m/Y à H:i') ?? '',
                $evenement->getLocation(),
                $billet->getCode(),
            ))
            ->attach($contenuPdf, sprintf('billet-%d.pdf', $inscription->getId()), 'application/pdf');

        $this->serviceMail->send($email);

        $billet->setMailEnvoyeLe(new \DateTimeImmutable());
        $this->gestionnaireEntites->flush();
    }
}
