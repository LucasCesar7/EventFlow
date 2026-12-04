<?php

namespace App\State;

use ApiPlatform\Metadata\Operation;
use ApiPlatform\State\ProcessorInterface;
use App\Entity\Inscription;
use App\Entity\User;
use App\Service\GestionnaireInscription;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;

/**
 * @implements ProcessorInterface<mixed, Inscription>
 */
final readonly class CreerInscriptionProcessor implements ProcessorInterface
{
    public function __construct(
        private Security $security,
        private GestionnaireInscription $gestionnaireInscription,
    ) {
    }

    public function process(mixed $data, Operation $operation, array $uriVariables = [], array $context = []): Inscription
    {
        $utilisateur = $this->security->getUser();
        if (!$utilisateur instanceof User) {
            throw new AccessDeniedHttpException('Vous devez être connecté pour vous inscrire.');
        }

        $evenementId = (int) ($uriVariables['evenementId'] ?? 0);

        return $this->gestionnaireInscription->inscrire($utilisateur, $evenementId);
    }
}
