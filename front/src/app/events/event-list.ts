import { DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';
import {
  estEvenementPasse,
  extraireErreurApi,
  formaterPlacesRestantes,
  formaterPrix,
  SEUIL_DERNIERES_PLACES,
} from './evenement-format';
import { EventItem, EventService } from './event.service';
import {
  ElementInscription,
  extraireIdEvenementDepuisIri,
  InscriptionService,
} from './inscription.service';

type FiltreTarif = 'tous' | 'gratuit' | 'payant';

@Component({
  selector: 'app-event-list',
  imports: [DatePipe, RouterLink],
  template: `
    <div class="entete-page">
      <div>
        <h1>Événements</h1>
        <p class="sous-titre">
          Consultez les prochaines dates, les places disponibles et réservez votre accès.
        </p>
      </div>
    </div>

    @if (retourPaiement() === 'succes') {
      <div class="banniere banniere-succes" role="status">
        <span>
          Paiement pris en compte. Votre inscription passe en statut « Payée » dès réception de la
          confirmation Stripe.
        </span>
        <button type="button" class="lien-fermer" (click)="fermerBanniere()">Fermer</button>
      </div>
    } @else if (retourPaiement() === 'annule') {
      <div class="banniere banniere-avertissement" role="status">
        <span>
          Paiement annulé. Votre place reste réservée temporairement ; vous pouvez annuler votre
          inscription si vous ne souhaitez plus participer.
        </span>
        <button type="button" class="lien-fermer" (click)="fermerBanniere()">Fermer</button>
      </div>
    }

    @if (messageSucces()) {
      <div class="banniere banniere-succes" role="status">
        <span>{{ messageSucces() }}</span>
        <button type="button" class="lien-fermer" (click)="messageSucces.set(null)">Fermer</button>
      </div>
    }

    <section class="barre-filtres" aria-label="Filtrer les événements">
      <div class="champ-groupe">
        <label for="filtre-recherche">Rechercher</label>
        <input
          id="filtre-recherche"
          type="search"
          placeholder="Titre ou lieu…"
          [value]="recherche()"
          (input)="recherche.set($any($event.target).value)"
        />
      </div>

      <div class="champ-groupe">
        <label for="filtre-tarif">Tarif</label>
        <select
          id="filtre-tarif"
          [value]="filtreTarif()"
          (change)="filtreTarif.set($any($event.target).value)"
        >
          <option value="tous">Tous les tarifs</option>
          <option value="gratuit">Gratuit</option>
          <option value="payant">Payant</option>
        </select>
      </div>

      <label class="case-filtre">
        <input
          type="checkbox"
          [checked]="disponiblesUniquement()"
          (change)="disponiblesUniquement.set($any($event.target).checked)"
        />
        <span>Places disponibles uniquement</span>
      </label>
    </section>

    @if (erreur()) {
      <div class="banniere banniere-erreur" role="alert">
        <span>{{ erreur() }}</span>
        <button type="button" class="lien-fermer" (click)="chargerDonnees()">Réessayer</button>
      </div>
    } @else if (evenements() === null) {
      <ul class="cards" aria-label="Chargement des événements">
        @for (item of [1, 2, 3]; track item) {
          <li class="squelette-carte" aria-hidden="true">
            <div class="squelette-barre courte"></div>
            <div class="squelette-barre titre"></div>
            <div class="squelette-barre"></div>
            <div class="squelette-barre courte"></div>
          </li>
        }
      </ul>
    } @else if (evenementsFiltres().length === 0) {
      <div class="etat-vide">
        <h2>
          @if (filtresActifs()) {
            Aucun événement pour ces critères
          } @else {
            Aucun événement prévu pour le moment
          }
        </h2>
        <p>
          @if (filtresActifs()) {
            Essayez d'élargir votre recherche ou de réinitialiser les filtres actifs.
          } @else {
            Les prochains événements apparaîtront ici dès leur publication.
          }
        </p>
        @if (filtresActifs()) {
          <button type="button" class="bouton-secondaire" (click)="reinitialiserFiltres()">
            Réinitialiser les filtres
          </button>
        }
      </div>
    } @else {
      <ul class="cards">
        @for (evenement of evenementsFiltres(); track evenement.id) {
          @let inscription = obtenirInscription(evenement.id);
          @let estPasse = verifierPasse(evenement.startsAt);
          @let estComplet = evenement.placesRestantes <= 0;
          @let dernieresPlaces = !estComplet && evenement.placesRestantes <= seuilDernieresPlaces;
          @let estEnCours = evenementsEnCours().has(evenement.id);
          @let erreurAction = erreursAction().get(evenement.id);
          @let enConfirmation = confirmationAnnulationId() === evenement.id;

          <li class="card">
            <div class="carte-haut">
              <div
                class="bloc-date tabulaire"
                [attr.aria-label]="evenement.startsAt | date: 'd MMMM y'"
              >
                <span class="bloc-date-jour">{{ evenement.startsAt | date: 'dd' }}</span>
                <span class="bloc-date-mois">{{ evenement.startsAt | date: 'MMM' }}</span>
              </div>

              <div class="badges">
                @if (inscription?.statut === 'payee') {
                  <span class="badge badge-ok">Payée</span>
                } @else if (inscription?.statut === 'confirmee') {
                  <span class="badge badge-ok">Inscrit</span>
                } @else if (inscription?.statut === 'en_attente_paiement') {
                  <span class="badge badge-alerte">En attente</span>
                }

                @if (estPasse) {
                  <span class="badge badge-neutre">Passé</span>
                } @else if (estComplet) {
                  <span class="badge badge-complet">Complet</span>
                } @else if (!inscription && dernieresPlaces) {
                  <span class="badge badge-alerte">Dernières places</span>
                }
              </div>
            </div>

            <h2 class="carte-titre">
              <a [routerLink]="['/events', evenement.id]">{{ evenement.title }}</a>
            </h2>

            <div class="carte-metas">
              <div class="meta-ligne tabulaire">
                <svg class="icone-svg" viewBox="0 0 24 24" aria-hidden="true">
                  <circle cx="12" cy="12" r="9" />
                  <path d="M12 7v5l3 2" />
                </svg>
                <span>{{ evenement.startsAt | date: 'EEEE d MMMM y, HH:mm' }}</span>
              </div>
              <div class="meta-ligne">
                <svg class="icone-svg" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M12 21s-6-5.3-6-10a6 6 0 1 1 12 0c0 4.7-6 10-6 10z" />
                  <circle cx="12" cy="11" r="2.2" />
                </svg>
                <span>{{ evenement.location }}</span>
              </div>
            </div>

            <div class="carte-pied">
              <div class="carte-resume">
                <span class="prix tabulaire">{{
                  formaterPrixEvenement(evenement.prixCentimes)
                }}</span>
                <span
                  class="places-texte tabulaire"
                  [class.complet]="estComplet"
                  [class.alerte]="dernieresPlaces"
                >
                  {{ formaterPlaces(evenement.placesRestantes, evenement.capacity) }}
                </span>
              </div>

              @if (enConfirmation && inscription) {
                <div
                  class="confirmation-ligne"
                  role="region"
                  aria-label="Confirmation d'annulation"
                >
                  <span>Confirmer l'annulation de votre place ?</span>
                  <div class="confirmation-boutons">
                    <button
                      type="button"
                      class="bouton-danger bouton-compact"
                      [disabled]="estEnCours"
                      (click)="annuler(evenement, inscription)"
                    >
                      {{ estEnCours ? 'Annulation…' : 'Oui, annuler' }}
                    </button>
                    <button
                      type="button"
                      class="bouton-secondaire bouton-compact"
                      [disabled]="estEnCours"
                      (click)="confirmationAnnulationId.set(null)"
                    >
                      Garder ma place
                    </button>
                  </div>
                </div>
              } @else {
                <div class="carte-actions">
                  <a class="lien-detail" [routerLink]="['/events', evenement.id]">
                    @if (inscription?.statut === 'confirmee' || inscription?.statut === 'payee') {
                      Détails et billet
                    } @else {
                      Voir le détail
                    }
                  </a>

                  @if (inscription) {
                    <button
                      type="button"
                      class="bouton-secondaire bouton-compact"
                      [disabled]="estEnCours"
                      (click)="confirmationAnnulationId.set(evenement.id)"
                    >
                      Annuler
                    </button>
                  } @else {
                    <button
                      type="button"
                      class="bouton-compact"
                      [disabled]="estEnCours || estComplet || estPasse"
                      (click)="inscrire(evenement)"
                    >
                      @if (estEnCours) {
                        {{ evenement.prixCentimes > 0 ? 'Redirection…' : 'Réservation…' }}
                      } @else if (estPasse) {
                        Terminé
                      } @else if (estComplet) {
                        Complet
                      } @else if (evenement.prixCentimes > 0) {
                        Payer {{ formaterPrixEvenement(evenement.prixCentimes) }}
                      } @else {
                        S'inscrire
                      }
                    </button>
                  }
                </div>
              }

              @if (erreurAction) {
                <p class="error" role="alert">{{ erreurAction }}</p>
              }
            </div>
          </li>
        }
      </ul>
    }
  `,
})
export class EventList {
  private readonly serviceEvenements = inject(EventService);
  private readonly serviceInscriptions = inject(InscriptionService);
  private readonly routeActive = inject(ActivatedRoute);
  private readonly routeur = inject(Router);

  protected readonly seuilDernieresPlaces = SEUIL_DERNIERES_PLACES;
  protected readonly evenements = signal<EventItem[] | null>(null);
  protected readonly inscriptionsParEvenementId = signal<Map<number, ElementInscription>>(
    new Map(),
  );
  protected readonly evenementsEnCours = signal<Set<number>>(new Set());
  protected readonly erreursAction = signal<Map<number, string>>(new Map());
  protected readonly erreur = signal<string | null>(null);
  protected readonly messageSucces = signal<string | null>(null);
  protected readonly retourPaiement = signal<'succes' | 'annule' | null>(null);
  protected readonly confirmationAnnulationId = signal<number | null>(null);

  protected readonly recherche = signal('');
  protected readonly filtreTarif = signal<FiltreTarif>('tous');
  protected readonly disponiblesUniquement = signal(false);

  protected readonly filtresActifs = computed(
    () =>
      this.recherche().trim() !== '' ||
      this.filtreTarif() !== 'tous' ||
      this.disponiblesUniquement(),
  );

  protected readonly evenementsFiltres = computed(() => {
    const liste = this.evenements();
    if (liste === null) {
      return [];
    }

    const terme = this.recherche().trim().toLowerCase();
    const tarif = this.filtreTarif();
    const dispoSeulement = this.disponiblesUniquement();

    return liste.filter((evenement) => {
      if (
        terme !== '' &&
        !evenement.title.toLowerCase().includes(terme) &&
        !evenement.location.toLowerCase().includes(terme)
      ) {
        return false;
      }
      if (tarif === 'gratuit' && evenement.prixCentimes > 0) {
        return false;
      }
      if (tarif === 'payant' && evenement.prixCentimes <= 0) {
        return false;
      }
      if (dispoSeulement && evenement.placesRestantes <= 0) {
        return false;
      }
      return true;
    });
  });

  constructor() {
    const paramPaiement = this.routeActive.snapshot.queryParamMap.get('paiement');
    if (paramPaiement === 'succes' || paramPaiement === 'annule') {
      this.retourPaiement.set(paramPaiement);
    }
    this.chargerDonnees();
  }

  protected formaterPrixEvenement(prixCentimes: number): string {
    return formaterPrix(prixCentimes);
  }

  protected formaterPlaces(placesRestantes: number, capacite: number): string {
    return formaterPlacesRestantes(placesRestantes, capacite);
  }

  protected verifierPasse(startsAt: string): boolean {
    return estEvenementPasse(startsAt);
  }

  protected reinitialiserFiltres(): void {
    this.recherche.set('');
    this.filtreTarif.set('tous');
    this.disponiblesUniquement.set(false);
  }

  protected fermerBanniere(): void {
    this.retourPaiement.set(null);
    void this.routeur.navigate([], { replaceUrl: true, queryParams: {} });
  }

  protected obtenirInscription(evenementId: number): ElementInscription | undefined {
    return this.inscriptionsParEvenementId().get(evenementId);
  }

  protected inscrire(evenement: EventItem): void {
    this.effacerErreurAction(evenement.id);
    this.messageSucces.set(null);
    this.definirEnCours(evenement.id, true);

    this.serviceInscriptions.inscrire(evenement.id).subscribe({
      next: (inscription) => {
        if (inscription.urlPaiement) {
          this.redirigerVersPaiement(inscription.urlPaiement);
          return;
        }
        this.definirEnCours(evenement.id, false);
        this.messageSucces.set(`Inscription confirmée pour « ${evenement.title} ».`);
        this.chargerDonnees();
      },
      error: (err: unknown) => {
        this.definirEnCours(evenement.id, false);
        this.definirErreurAction(
          evenement.id,
          extraireErreurApi(err, "Impossible de s'inscrire à cet événement."),
        );
        this.chargerDonnees();
      },
    });
  }

  protected annuler(evenement: EventItem, inscription: ElementInscription): void {
    this.effacerErreurAction(evenement.id);
    this.messageSucces.set(null);
    this.definirEnCours(evenement.id, true);

    this.serviceInscriptions.annuler(inscription.id).subscribe({
      next: () => {
        this.definirEnCours(evenement.id, false);
        this.confirmationAnnulationId.set(null);
        this.messageSucces.set(`Inscription annulée pour « ${evenement.title} ».`);
        this.chargerDonnees();
      },
      error: (err: unknown) => {
        this.definirEnCours(evenement.id, false);
        this.definirErreurAction(
          evenement.id,
          extraireErreurApi(err, "Impossible d'annuler cette inscription."),
        );
      },
    });
  }

  /** Redirige le navigateur vers la page de paiement externe (isolée pour les tests). */
  protected redirigerVersPaiement(url: string): void {
    window.location.assign(url);
  }

  protected chargerDonnees(): void {
    this.erreur.set(null);
    forkJoin({
      evenements: this.serviceEvenements.list(),
      inscriptions: this.serviceInscriptions.listerMesInscriptions(),
    }).subscribe({
      next: ({ evenements, inscriptions }) => {
        this.evenements.set(evenements);
        const parEvenement = new Map<number, ElementInscription>();
        for (const inscription of inscriptions) {
          if (inscription.statut === 'annulee') {
            continue;
          }
          const evenementId = extraireIdEvenementDepuisIri(inscription.evenement);
          if (evenementId !== null) {
            parEvenement.set(evenementId, inscription);
          }
        }
        this.inscriptionsParEvenementId.set(parEvenement);
      },
      error: () =>
        this.erreur.set("Impossible de charger les événements. L'API est-elle démarrée ?"),
    });
  }

  private definirEnCours(evenementId: number, enCours: boolean): void {
    const suivant = new Set(this.evenementsEnCours());
    if (enCours) {
      suivant.add(evenementId);
    } else {
      suivant.delete(evenementId);
    }
    this.evenementsEnCours.set(suivant);
  }

  private definirErreurAction(evenementId: number, message: string): void {
    const suivant = new Map(this.erreursAction());
    suivant.set(evenementId, message);
    this.erreursAction.set(suivant);
  }

  private effacerErreurAction(evenementId: number): void {
    if (!this.erreursAction().has(evenementId)) {
      return;
    }
    const suivant = new Map(this.erreursAction());
    suivant.delete(evenementId);
    this.erreursAction.set(suivant);
  }
}
