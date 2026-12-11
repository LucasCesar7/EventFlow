<?php

namespace App\Controller;

use App\Service\GestionnaireValidationBillet;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\IsGranted;

final readonly class ValiderBilletController
{
    public function __construct(
        private GestionnaireValidationBillet $gestionnaireValidation,
    ) {
    }

    #[Route('/api/billets/{code}/valider', name: 'valider_billet', methods: ['POST'])]
    #[IsGranted('ROLE_SCANNER')]
    public function __invoke(string $code, Request $requete): JsonResponse
    {
        $dateScan = null;
        $contenu = $requete->getContent();
        if ('' !== $contenu) {
            try {
                $donnees = json_decode($contenu, true, 512, \JSON_THROW_ON_ERROR);
                if (\is_array($donnees) && isset($donnees['scanneLe']) && \is_string($donnees['scanneLe'])) {
                    $dateScan = new \DateTimeImmutable($donnees['scanneLe']);
                }
            } catch (\Throwable) {
                // On ignore une date malformée et on utilise l'heure serveur
            }
        }

        $resultat = $this->gestionnaireValidation->valider($code, $dateScan);
        $codeHttp = $resultat['codeHttp'];
        unset($resultat['codeHttp']);

        return new JsonResponse($resultat, $codeHttp);
    }
}
