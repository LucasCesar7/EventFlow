import { DatePipe } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';
import { extraireErreurApi, formaterPrix, telechargerBlobPdf } from './evenement-format';
import { EventItem, EventService } from './event.service';
import {
  ElementInscription,
  extraireIdEvenementDepuisIri,
  InscriptionService,
} from './inscription.service';

interface InscriptionComplete {
  inscription: ElementInscription;
  evenement: EventItem | null;
}

@Component({
  selector: 'app-mes-inscriptions',
  imports: [DatePipe, RouterLink],
  template: `
    <div class="entete-page">
      <div>
        <h1>Mes inscriptions</h1>
        <p class="sous-titre">
          Retrouvez vos places réservées, téléchargez vos billets PDF ou annulez une inscription.
        </p>
      </div>
    </div>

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
    } @else if (lignes() === null) {
      <ul class="liste-inscriptions" aria-label="Chargement de vos inscriptions">
        @for (item of [1, 2]; track item) {
          <li class="squelette-carte" style="min-height: 110px" aria-hidden="true">
            <div class="squelette-barre titre"></div>
            <div class="squelette-barre courte"></div>
          </li>
        }
      </ul>
    } @else if (lignes()!.length === 0) {
      <div class="etat-vide">
        <h2>Aucune inscription en cours</h2>
        <p>Vous n'êtes inscrit à aucun événement pour le moment.</p>
        <a routerLink="/events" class="bouton-lien">Parcourir les événements</a>
      </div>
    } @else {
      <ul class="liste-inscriptions">
        @for (ligne of lignes()!; track ligne.inscription.id) {
          @let insc = ligne.inscription;
          @let ev = ligne.evenement;
          @let estEnCours = actionsEnCours().has(insc.id);
          @let erreurLigne = erreursParInscription().get(insc.id);
          @let enConfirmation = confirmationAnnulationId() === insc.id;

          <li class="ligne-inscription">
            <div class="ligne-inscription-infos">
              @if (ev) {
                <div class="bloc-date tabulaire">
                  <span class="bloc-date-jour">{{ ev.startsAt | date: 'dd' }}</span>
                  <span class="bloc-date-mois">{{ ev.startsAt | date: 'MMM' }}</span>
                </div>
              }

              <div style="min-width: 0">
                <div class="badges" style="margin-bottom: 6px">
                  @if (insc.statut === 'payee') {
                    <span class="badge badge-ok">Payée</span>
                  } @else if (insc.statut === 'confirmee') {
                    <span class="badge badge-ok">Confirmée</span>
                  } @else if (insc.statut === 'en_attente_paiement') {
                    <span class="badge badge-alerte">En attente de paiement</span>
                  }
                </div>

                <h2 class="carte-titre">
                  @if (ev) {
                    <a [routerLink]="['/events', ev.id]">{{ ev.title }}</a>
                  } @else {
                    Événement #{{ insc.id }}
                  }
                </h2>

                @if (ev) {
                  <p class="muted tabulaire" style="margin: 4px 0 0">
                    {{ ev.startsAt | date: 'EEEE d MMMM y, HH:mm' }} · {{ ev.location }} ·
                    {{ formaterPrixEvenement(ev.prixCentimes) }}
                  </p>
                }

                @if (erreurLigne) {
                  <p class="error" role="alert">{{ erreurLigne }}</p>
                }
              </div>
            </div>

            @if (enConfirmation) {
              <div class="confirmation-ligne" role="region" aria-label="Confirmation d'annulation">
                <span>Annuler cette inscription et libérer la place ?</span>
                <div class="confirmation-boutons">
                  <button
                    type="button"
                    class="bouton-danger bouton-compact"
                    [disabled]="estEnCours"
                    (click)="annuler(ligne)"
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
              <div class="ligne-inscription-actions">
                @if (insc.statut === 'confirmee' || insc.statut === 'payee') {
                  <button
                    type="button"
                    class="bouton-compact"
                    [disabled]="estEnCours"
                    (click)="telechargerBillet(insc)"
                  >
                    {{ estEnCours ? 'Téléchargement…' : 'Télécharger le billet' }}
                  </button>
                }
                <button
                  type="button"
                  class="bouton-secondaire bouton-compact"
                  [disabled]="estEnCours"
                  (click)="confirmationAnnulationId.set(insc.id)"
                >
                  Annuler
                </button>
              </div>
            }
          </li>
        }
      </ul>
    }
  `,
})
export class MesInscriptions {
  private readonly serviceEvenements = inject(EventService);
  private readonly serviceInscriptions = inject(InscriptionService);

  protected readonly lignes = signal<InscriptionComplete[] | null>(null);
  protected readonly erreur = signal<string | null>(null);
  protected readonly messageSucces = signal<string | null>(null);
  protected readonly actionsEnCours = signal<Set<number>>(new Set());
  protected readonly erreursParInscription = signal<Map<number, string>>(new Map());
  protected readonly confirmationAnnulationId = signal<number | null>(null);

  constructor() {
    this.chargerDonnees();
  }

  protected formaterPrixEvenement(prixCentimes: number): string {
    return formaterPrix(prixCentimes);
  }

  protected chargerDonnees(): void {
    this.erreur.set(null);
    forkJoin({
      evenements: this.serviceEvenements.list(),
      inscriptions: this.serviceInscriptions.listerMesInscriptions(),
    }).subscribe({
      next: ({ evenements, inscriptions }) => {
        const evenementsParId = new Map(evenements.map((ev) => [ev.id, ev]));
        const actives = inscriptions
          .filter((item) => item.statut !== 'annulee')
          .map((inscription) => {
            const eventId = extraireIdEvenementDepuisIri(inscription.evenement);
            return {
              inscription,
              evenement: eventId !== null ? (evenementsParId.get(eventId) ?? null) : null,
            };
          });
        this.lignes.set(actives);
      },
      error: () =>
        this.erreur.set("Impossible de charger vos inscriptions. L'API est-elle démarrée ?"),
    });
  }

  protected telechargerBillet(inscription: ElementInscription): void {
    this.effacerErreurLigne(inscription.id);
    this.definirEnCours(inscription.id, true);

    this.serviceInscriptions.telechargerBillet(inscription.id).subscribe({
      next: (fichierPdf) => {
        this.definirEnCours(inscription.id, false);
        telechargerBlobPdf(fichierPdf, `billet-${inscription.id}.pdf`);
      },
      error: (err: unknown) => {
        this.definirEnCours(inscription.id, false);
        this.definirErreurLigne(
          inscription.id,
          extraireErreurApi(err, 'Impossible de télécharger le billet PDF.'),
        );
      },
    });
  }

  protected annuler(ligne: InscriptionComplete): void {
    const id = ligne.inscription.id;
    this.effacerErreurLigne(id);
    this.messageSucces.set(null);
    this.definirEnCours(id, true);

    this.serviceInscriptions.annuler(id).subscribe({
      next: () => {
        this.definirEnCours(id, false);
        this.confirmationAnnulationId.set(null);
        const titre = ligne.evenement?.title ?? `#${id}`;
        this.messageSucces.set(`Inscription annulée pour « ${titre} ».`);
        this.chargerDonnees();
      },
      error: (err: unknown) => {
        this.definirEnCours(id, false);
        this.definirErreurLigne(
          id,
          extraireErreurApi(err, "Impossible d'annuler cette inscription."),
        );
      },
    });
  }

  private definirEnCours(id: number, enCours: boolean): void {
    const suivant = new Set(this.actionsEnCours());
    if (enCours) {
      suivant.add(id);
    } else {
      suivant.delete(id);
    }
    this.actionsEnCours.set(suivant);
  }

  private definirErreurLigne(id: number, message: string): void {
    const suivant = new Map(this.erreursParInscription());
    suivant.set(id, message);
    this.erreursParInscription.set(suivant);
  }

  private effacerErreurLigne(id: number): void {
    if (!this.erreursParInscription().has(id)) {
      return;
    }
    const suivant = new Map(this.erreursParInscription());
    suivant.delete(id);
    this.erreursParInscription.set(suivant);
  }
}
