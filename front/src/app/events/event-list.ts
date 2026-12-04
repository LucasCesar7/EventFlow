import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { forkJoin } from 'rxjs';
import { EventItem, EventService } from './event.service';
import {
  ElementInscription,
  extraireIdEvenementDepuisIri,
  InscriptionService,
} from './inscription.service';

/** Extrait un message d'erreur lisible depuis une réponse d'erreur API Platform. */
function extraireErreurApi(erreur: unknown, messageParDefaut: string): string {
  if (erreur instanceof HttpErrorResponse && erreur.error && typeof erreur.error === 'object') {
    const corps = erreur.error as Record<string, unknown>;
    if (typeof corps['detail'] === 'string' && corps['detail'].trim() !== '') {
      return corps['detail'];
    }
    if (
      typeof corps['hydra:description'] === 'string' &&
      corps['hydra:description'].trim() !== ''
    ) {
      return corps['hydra:description'];
    }
    if (typeof corps['message'] === 'string' && corps['message'].trim() !== '') {
      return corps['message'];
    }
  }
  return messageParDefaut;
}

@Component({
  selector: 'app-event-list',
  imports: [DatePipe],
  template: `
    <h1>Événements à venir</h1>

    @if (erreur()) {
      <p class="error" role="alert">{{ erreur() }}</p>
    } @else if (evenements() === null) {
      <p>Chargement…</p>
    } @else {
      <ul class="cards">
        @for (evenement of evenements(); track evenement.id) {
          @let inscription = obtenirInscription(evenement.id);
          @let estComplet = evenement.placesRestantes <= 0;
          @let estEnCours = evenementsEnCours().has(evenement.id);
          @let erreurAction = erreursAction().get(evenement.id);

          <li class="card">
            <div class="card-header">
              <h2>{{ evenement.title }}</h2>
              <div class="badges">
                @if (inscription) {
                  <span class="badge badge-inscrit">Inscrit</span>
                }
                @if (estComplet) {
                  <span class="badge badge-complet">Complet</span>
                }
              </div>
            </div>

            <p>
              {{ evenement.startsAt | date: 'EEEE d MMMM y, HH:mm' }} · {{ evenement.location }}
            </p>
            <p class="muted">
              {{ evenement.placesRestantes }}
              {{ evenement.placesRestantes > 1 ? 'places restantes' : 'place restante' }}
              / {{ evenement.capacity }}
            </p>

            <div class="card-actions">
              @if (inscription) {
                <button
                  type="button"
                  class="secondary"
                  [disabled]="estEnCours"
                  (click)="annuler(evenement, inscription)"
                >
                  {{ estEnCours ? 'Annulation…' : 'Annuler' }}
                </button>
              } @else {
                <button
                  type="button"
                  [disabled]="estEnCours || estComplet"
                  (click)="inscrire(evenement)"
                >
                  {{ estEnCours ? 'Inscription…' : "S'inscrire" }}
                </button>
              }
            </div>

            @if (erreurAction) {
              <p class="error" role="alert">{{ erreurAction }}</p>
            }
          </li>
        } @empty {
          <li>Aucun événement pour le moment.</li>
        }
      </ul>
    }
  `,
})
export class EventList {
  private readonly serviceEvenements = inject(EventService);
  private readonly serviceInscriptions = inject(InscriptionService);

  protected readonly evenements = signal<EventItem[] | null>(null);
  protected readonly inscriptionsParEvenementId = signal<Map<number, ElementInscription>>(
    new Map(),
  );
  protected readonly evenementsEnCours = signal<Set<number>>(new Set());
  protected readonly erreursAction = signal<Map<number, string>>(new Map());
  protected readonly erreur = signal<string | null>(null);

  constructor() {
    this.chargerDonnees();
  }

  protected obtenirInscription(evenementId: number): ElementInscription | undefined {
    return this.inscriptionsParEvenementId().get(evenementId);
  }

  protected inscrire(evenement: EventItem): void {
    this.effacerErreurAction(evenement.id);
    this.definirEnCours(evenement.id, true);

    this.serviceInscriptions.inscrire(evenement.id).subscribe({
      next: () => {
        this.definirEnCours(evenement.id, false);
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
    this.definirEnCours(evenement.id, true);

    this.serviceInscriptions.annuler(inscription.id).subscribe({
      next: () => {
        this.definirEnCours(evenement.id, false);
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

  private chargerDonnees(): void {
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
