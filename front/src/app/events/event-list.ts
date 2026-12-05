import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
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

/** Formate un prix en centimes vers une chaîne lisible en euros (ex : 1500 -> "15,00 €"). */
function formaterPrix(prixCentimes: number): string {
  if (prixCentimes <= 0) {
    return 'Gratuit';
  }
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: 'EUR',
  }).format(prixCentimes / 100);
}

@Component({
  selector: 'app-event-list',
  imports: [DatePipe],
  template: `
    <h1>Événements à venir</h1>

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
          Paiement annulé. Votre place reste réservée quelques minutes ; vous pouvez annuler votre
          inscription si vous ne souhaitez plus participer.
        </span>
        <button type="button" class="lien-fermer" (click)="fermerBanniere()">Fermer</button>
      </div>
    }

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
                @if (inscription?.statut === 'payee') {
                  <span class="badge badge-inscrit">Payée</span>
                } @else if (inscription?.statut === 'confirmee') {
                  <span class="badge badge-inscrit">Inscrit</span>
                } @else if (inscription?.statut === 'en_attente_paiement') {
                  <span class="badge badge-attente">En attente</span>
                }
                @if (estComplet) {
                  <span class="badge badge-complet">Complet</span>
                }
              </div>
            </div>

            <p class="card-meta">
              {{ evenement.startsAt | date: 'EEEE d MMMM y, HH:mm' }} · {{ evenement.location }}
            </p>

            <div class="card-infos">
              <span class="prix">{{ formaterPrixEvenement(evenement.prixCentimes) }}</span>
              <span class="muted">
                {{ evenement.placesRestantes }}
                {{ evenement.placesRestantes > 1 ? 'places restantes' : 'place restante' }}
                / {{ evenement.capacity }}
              </span>
            </div>

            <div class="card-actions">
              @if (inscription) {
                @if (inscription.statut === 'confirmee' || inscription.statut === 'payee') {
                  <button
                    type="button"
                    [disabled]="estEnCours"
                    (click)="telechargerBillet(evenement, inscription)"
                  >
                    {{ estEnCours ? 'Téléchargement…' : 'Télécharger mon billet' }}
                  </button>
                }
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
                  @if (estEnCours) {
                    {{ evenement.prixCentimes > 0 ? 'Redirection…' : 'Inscription…' }}
                  } @else if (evenement.prixCentimes > 0) {
                    Payer {{ formaterPrixEvenement(evenement.prixCentimes) }}
                  } @else {
                    S'inscrire
                  }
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
  private readonly routeActive = inject(ActivatedRoute);
  private readonly routeur = inject(Router);

  protected readonly evenements = signal<EventItem[] | null>(null);
  protected readonly inscriptionsParEvenementId = signal<Map<number, ElementInscription>>(
    new Map(),
  );
  protected readonly evenementsEnCours = signal<Set<number>>(new Set());
  protected readonly erreursAction = signal<Map<number, string>>(new Map());
  protected readonly erreur = signal<string | null>(null);
  protected readonly retourPaiement = signal<'succes' | 'annule' | null>(null);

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

  protected fermerBanniere(): void {
    this.retourPaiement.set(null);
    void this.routeur.navigate([], { replaceUrl: true, queryParams: {} });
  }

  protected obtenirInscription(evenementId: number): ElementInscription | undefined {
    return this.inscriptionsParEvenementId().get(evenementId);
  }

  protected inscrire(evenement: EventItem): void {
    this.effacerErreurAction(evenement.id);
    this.definirEnCours(evenement.id, true);

    this.serviceInscriptions.inscrire(evenement.id).subscribe({
      next: (inscription) => {
        if (inscription.urlPaiement) {
          this.redirigerVersPaiement(inscription.urlPaiement);
          return;
        }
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

  /** Redirige le navigateur vers la page de paiement externe (méthode isolée pour les tests). */
  protected redirigerVersPaiement(url: string): void {
    window.location.assign(url);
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

  protected telechargerBillet(evenement: EventItem, inscription: ElementInscription): void {
    this.effacerErreurAction(evenement.id);
    this.definirEnCours(evenement.id, true);

    this.serviceInscriptions.telechargerBillet(inscription.id).subscribe({
      next: (fichierPdf) => {
        this.definirEnCours(evenement.id, false);
        this.declencherTelechargementPdf(fichierPdf, `billet-${inscription.id}.pdf`);
      },
      error: (err: unknown) => {
        this.definirEnCours(evenement.id, false);
        this.definirErreurAction(
          evenement.id,
          extraireErreurApi(err, 'Impossible de télécharger le billet PDF.'),
        );
      },
    });
  }

  /** Déclenche le téléchargement navigateur d'un Blob PDF (isolé pour les tests). */
  protected declencherTelechargementPdf(fichierPdf: Blob, nomFichier: string): void {
    const urlTemporaire = URL.createObjectURL(fichierPdf);
    const lien = document.createElement('a');
    lien.href = urlTemporaire;
    lien.download = nomFichier;
    lien.click();
    URL.revokeObjectURL(urlTemporaire);
  }
}
