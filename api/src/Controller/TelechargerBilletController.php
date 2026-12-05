<?php

namespace App\Controller;

use App\Entity\Billet;
use App\Entity\User;
use App\Enum\StatutInscription;
use App\Repository\InscriptionRepository;
use App\Service\GenerateurBilletPdf;
use Doctrine\DBAL\Exception\UniqueConstraintViolationException;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\ConflictHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\Routing\Attribute\Route;

final readonly class TelechargerBilletController
{
    public function __construct(
        private Security $securite,
        private InscriptionRepository $depotInscription,
        private EntityManagerInterface $gestionnaireEntites,
        private GenerateurBilletPdf $generateurBilletPdf,
    ) {
    }

    #[Route('/api/inscriptions/{id}/billet', name: 'telecharger_billet', methods: ['GET'], requirements: ['id' => '\d+'])]
    public function __invoke(int $id): Response
    {
        $utilisateur = $this->securite->getUser();
        if (!$utilisateur instanceof User) {
            throw new AccessDeniedHttpException('Vous devez être connecté pour télécharger votre billet.');
        }

        $inscription = $this->depotInscription->find($id);
        if (null === $inscription) {
            throw new NotFoundHttpException('Inscription introuvable.');
        }

        if ($inscription->getUtilisateur()->getId() !== $utilisateur->getId()) {
            throw new AccessDeniedHttpException('Vous ne pouvez pas télécharger le billet d\'un autre participant.');
        }

        if (!\in_array($inscription->getStatut(), [StatutInscription::CONFIRMEE, StatutInscription::PAYEE], true)) {
            throw new ConflictHttpException('Le billet n\'est disponible qu\'une fois l\'inscription confirmée ou payée.');
        }

        // Si le worker n'a pas encore créé le billet (ex. RabbitMQ/worker arrêté), on le crée à la volée
        $billet = $inscription->getBillet();
        if (null === $billet) {
            $billet = new Billet($inscription);
            $this->gestionnaireEntites->persist($billet);

            try {
                $this->gestionnaireEntites->flush();
            } catch (UniqueConstraintViolationException) {
                $this->gestionnaireEntites->clear();
                $inscription = $this->depotInscription->find($id);
                $billet = $inscription?->getBillet();
                if (null === $billet) {
                    throw new NotFoundHttpException('Billet introuvable.');
                }
            }
        }

        $contenuPdf = $this->generateurBilletPdf->generer($billet);

        return new Response($contenuPdf, Response::HTTP_OK, [
            'Content-Type' => 'application/pdf',
            'Content-Disposition' => sprintf('attachment; filename="billet-%d.pdf"', $inscription->getId()),
        ]);
    }
}
