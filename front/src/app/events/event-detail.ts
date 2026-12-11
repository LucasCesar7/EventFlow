import { DatePipe } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';
import {
  estEvenementPasse,
  extraireErreurApi,
  formaterPlacesRestantes,
  formaterPrix,
  SEUIL_DERNIERES_PLACES,
  telechargerBlobPdf,
} from './evenement-format';
import { EventItem, EventService } from './event.service';
import {
  ElementInscription,
  extraireIdEvenementDepuisIri,
  InscriptionService,
} from './inscription.service';

@Component({
  selector: 'app-event-detail',
  imports: [DatePipe, RouterLink],
  template: `
    <a routerLink="/events" class="fil-ariane">
      <svg class="icone-svg" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M15 18l-6-6 6-6" />
      </svg>
      <span>Retour aux événements</span>
    </a>

    @if (messageSucces()) {
      <div class="banniere banniere-succes" role="status">
        <span>{{ messageSucces() }}</span>
        <button type="button" class="lien-fermer" (click)="messageSucces.set(null)">Fermer</button>
      </div>
    }

    @if (erreur()) {
      <div class="banniere banniere-erreur" role="alert">
        <span>{{ erreur() }}</span>
        <button type="button" class="lien-fermer" (click)="chargerDonnees()">Réessayer</button>
      </div>
    } @else if (evenement() === null) {
      <div class="detail-grille" aria-label="Chargement de l'événement">
        <div class="squelette-carte" aria-hidden="true">
          <div class="squelette-barre titre"></div>
          <div class="squelette-barre"></div>
          <div class="squelette-barre courte"></div>
        </div>
        <div class="squelette-carte" aria-hidden="true">
          <div class="squelette-barre courte"></div>
          <div class="squelette-barre"></div>
        </div>
      </div>
    } @else {
      @let ev = evenement()!;
      @let insc = inscription();
      @let estPasse = verifierPasse(ev.startsAt);
      @let estComplet = ev.placesRestantes <= 0;
      @let dernieresPlaces = !estComplet && ev.placesRestantes <= seuilDernieresPlaces;

      <div class="detail-grille">
        <article class="detail-contenu">
          <div class="badges">
            @if (insc?.statut === 'payee') {
              <span class="badge badge-ok">Payée</span>
            } @else if (insc?.statut === 'confirmee') {
              <span class="badge badge-ok">Inscrit</span>
            } @else if (insc?.statut === 'en_attente_paiement') {
              <span class="badge badge-alerte">En attente de paiement</span>
            }

            @if (estPasse) {
              <span class="badge badge-neutre">Événement passé</span>
            } @else if (estComplet) {
              <span class="badge badge-complet">Complet</span>
            } @else if (dernieresPlaces) {
              <span class="badge badge-alerte">Dernières places</span>
            }
          </div>

          <h1>{{ ev.title }}</h1>

          <div class="detail-infos">
            <div class="info-bloc">
              <span class="info-etiquette">Date et heure</span>
              <span class="tabulaire">{{ ev.startsAt | date: 'EEEE d MMMM y, HH:mm' }}</span>
            </div>
            <div class="info-bloc">
              <span class="info-etiquette">Lieu</span>
              <span>{{ ev.location }}</span>
            </div>
            <div class="info-bloc">
              <span class="info-etiquette">Disponibilité</span>
              <span class="tabulaire">{{ formaterPlaces(ev.placesRestantes, ev.capacity) }}</span>
            </div>
          </div>

          <div>
            <h2 style="margin: 0 0 8px; font-size: 1.05rem">Informations</h2>
            @if (ev.description) {
              <p class="detail-description">{{ ev.description }}</p>
            } @else {
              <p class="muted" style="margin: 0">
                Aucune description complémentaire n'a été renseignée pour cet événement.
              </p>
            }
          </div>
        </article>

        <aside class="bloc-reservation" aria-label="Réservation">
          <div>
            <span class="info-etiquette">Tarif</span>
            <p class="bloc-reservation-prix tabulaire">
              {{ formaterPrixEvenement(ev.prixCentimes) }}
            </p>
          </div>

          <p
            class="places-texte tabulaire"
            style="margin: 0"
            [class.complet]="estComplet"
            [class.alerte]="dernieresPlaces"
          >
            {{ formaterPlaces(ev.placesRestantes, ev.capacity) }}
          </p>

          @if (confirmationAnnulation() && insc) {
            <div class="confirmation-ligne" role="region" aria-label="Confirmation d'annulation">
              <span
                >Voulez-vous vraiment annuler votre inscription ? Votre place sera libérée.</span
              >
              <div class="confirmation-boutons">
                <button
                  type="button"
                  class="bouton-danger bouton-compact"
                  [disabled]="enCours()"
                  (click)="annuler(insc)"
                >
                  {{ enCours() ? 'Annulation…' : 'Oui, annuler' }}
                </button>
                <button
                  type="button"
                  class="bouton-secondaire bouton-compact"
                  [disabled]="enCours()"
                  (click)="confirmationAnnulation.set(false)"
                >
                  Garder ma place
                </button>
              </div>
            </div>
          } @else {
            <div class="bloc-reservation-actions">
              @if (insc) {
                @if (insc.statut === 'confirmee' || insc.statut === 'payee') {
                  <button
                    type="button"
                    class="bouton-pleine-largeur"
                    [disabled]="enCours()"
                    (click)="telechargerBillet(insc)"
                  >
                    {{ enCours() ? 'Téléchargement…' : 'Télécharger mon billet (PDF)' }}
                  </button>
                }
                <button
                  type="button"
                  class="bouton-secondaire bouton-pleine-largeur"
                  [disabled]="enCours()"
                  (click)="confirmationAnnulation.set(true)"
                >
                  Annuler mon inscription
                </button>
              } @else {
                <button
                  type="button"
                  class="bouton-pleine-largeur"
                  [disabled]="enCours() || estComplet || estPasse"
                  (click)="inscrire(ev)"
                >
                  @if (enCours()) {
                    {{ ev.prixCentimes > 0 ? 'Redirection vers Stripe…' : 'Réservation…' }}
                  } @else if (estPasse) {
                    Événement passé
                  } @else if (estComplet) {
                    Complet
                  } @else if (ev.prixCentimes > 0) {
                    Payer {{ formaterPrixEvenement(ev.prixCentimes) }}
                  } @else {
                    Réserver ma place
                  }
                </button>
              }
            </div>
          }

          @if (erreurAction()) {
            <p class="error" role="alert">{{ erreurAction() }}</p>
          }
        </aside>
      </div>
    }
  `,
})
export class EventDetail {
  private readonly routeActive = inject(ActivatedRoute);
  private readonly serviceEvenements = inject(EventService);
  private readonly serviceInscriptions = inject(InscriptionService);

  protected readonly seuilDernieresPlaces = SEUIL_DERNIERES_PLACES;
  protected readonly evenement = signal<EventItem | null>(null);
  protected readonly inscription = signal<ElementInscription | null>(null);
  protected readonly erreur = signal<string | null>(null);
  protected readonly erreurAction = signal<string | null>(null);
  protected readonly messageSucces = signal<string | null>(null);
  protected readonly enCours = signal(false);
  protected readonly confirmationAnnulation = signal(false);

  private readonly evenementId: number;

  constructor() {
    this.evenementId = Number(this.routeActive.snapshot.paramMap.get('id'));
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

  protected chargerDonnees(): void {
    if (!Number.isFinite(this.evenementId) || this.evenementId <= 0) {
      this.erreur.set('Identifiant d’événement invalide.');
      return;
    }

    this.erreur.set(null);
    forkJoin({
      evenement: this.serviceEvenements.getById(this.evenementId),
      inscriptions: this.serviceInscriptions.listerMesInscriptions(),
    }).subscribe({
      next: ({ evenement, inscriptions }) => {
        this.evenement.set(evenement);
        const trouvee =
          inscriptions.find(
            (item) =>
              item.statut !== 'annulee' &&
              extraireIdEvenementDepuisIri(item.evenement) === evenement.id,
          ) ?? null;
        this.inscription.set(trouvee);
      },
      error: (err: unknown) => {
        this.erreur.set(extraireErreurApi(err, 'Impossible de charger cet événement.'));
      },
    });
  }

  protected inscrire(evenement: EventItem): void {
    this.erreurAction.set(null);
    this.messageSucces.set(null);
    this.enCours.set(true);

    this.serviceInscriptions.inscrire(evenement.id).subscribe({
      next: (insc) => {
        if (insc.urlPaiement) {
          this.redirigerVersPaiement(insc.urlPaiement);
          return;
        }
        this.enCours.set(false);
        this.messageSucces.set('Votre place est réservée. Votre billet est disponible ci-contre.');
        this.chargerDonnees();
      },
      error: (err: unknown) => {
        this.enCours.set(false);
        this.erreurAction.set(extraireErreurApi(err, 'Impossible de réserver cet événement.'));
        this.chargerDonnees();
      },
    });
  }

  protected annuler(inscription: ElementInscription): void {
    this.erreurAction.set(null);
    this.messageSucces.set(null);
    this.enCours.set(true);

    this.serviceInscriptions.annuler(inscription.id).subscribe({
      next: () => {
        this.enCours.set(false);
        this.confirmationAnnulation.set(false);
        this.messageSucces.set('Votre inscription a bien été annulée.');
        this.chargerDonnees();
      },
      error: (err: unknown) => {
        this.enCours.set(false);
        this.erreurAction.set(extraireErreurApi(err, "Impossible d'annuler cette inscription."));
      },
    });
  }

  protected telechargerBillet(inscription: ElementInscription): void {
    this.erreurAction.set(null);
    this.enCours.set(true);

    this.serviceInscriptions.telechargerBillet(inscription.id).subscribe({
      next: (fichierPdf) => {
        this.enCours.set(false);
        telechargerBlobPdf(fichierPdf, `billet-${inscription.id}.pdf`);
      },
      error: (err: unknown) => {
        this.enCours.set(false);
        this.erreurAction.set(extraireErreurApi(err, 'Impossible de télécharger le billet PDF.'));
      },
    });
  }

  protected redirigerVersPaiement(url: string): void {
    window.location.assign(url);
  }
}
