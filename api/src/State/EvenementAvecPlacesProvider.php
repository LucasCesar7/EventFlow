<?php

namespace App\State;

use ApiPlatform\Doctrine\Orm\State\CollectionProvider;
use ApiPlatform\Doctrine\Orm\State\ItemProvider;
use ApiPlatform\Metadata\CollectionOperationInterface;
use ApiPlatform\Metadata\Operation;
use ApiPlatform\State\ProviderInterface;
use App\Entity\Event;
use App\Repository\InscriptionRepository;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/**
 * @implements ProviderInterface<Event>
 */
final readonly class EvenementAvecPlacesProvider implements ProviderInterface
{
    public function __construct(
        #[Autowire(service: CollectionProvider::class)]
        private ProviderInterface $collectionProvider,
        #[Autowire(service: ItemProvider::class)]
        private ProviderInterface $itemProvider,
        private InscriptionRepository $inscriptionRepository,
    ) {
    }

    public function provide(Operation $operation, array $uriVariables = [], array $context = []): object|array|null
    {
        if ($operation instanceof CollectionOperationInterface) {
            $resultat = $this->collectionProvider->provide($operation, $uriVariables, $context);

            if (!is_iterable($resultat)) {
                return $resultat;
            }

            /** @var list<Event> $evenements */
            $evenements = [];
            foreach ($resultat as $evenement) {
                if ($evenement instanceof Event) {
                    $evenements[] = $evenement;
                }
            }

            $compteurs = $this->inscriptionRepository->compterActivesParEvenements($evenements);

            foreach ($evenements as $evenement) {
                $nbInscrits = $compteurs[$evenement->getId()] ?? 0;
                $evenement->setPlacesRestantes(max(0, $evenement->getCapacity() - $nbInscrits));
            }

            return $resultat;
        }

        $evenement = $this->itemProvider->provide($operation, $uriVariables, $context);
        if ($evenement instanceof Event) {
            $nbInscrits = $this->inscriptionRepository->compterActivesPourEvenement($evenement);
            $evenement->setPlacesRestantes(max(0, $evenement->getCapacity() - $nbInscrits));
        }

        return $evenement;
    }
}
