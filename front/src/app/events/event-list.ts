import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { forkJoin } from 'rxjs';
import { EventItem, EventService } from './event.service';
import { extractEventIdFromIri, InscriptionItem, InscriptionService } from './inscription.service';

function extractApiError(err: unknown, fallback: string): string {
  if (err instanceof HttpErrorResponse && err.error && typeof err.error === 'object') {
    const body = err.error as Record<string, unknown>;
    if (typeof body['detail'] === 'string' && body['detail'].trim() !== '') {
      return body['detail'];
    }
    if (typeof body['hydra:description'] === 'string' && body['hydra:description'].trim() !== '') {
      return body['hydra:description'];
    }
    if (typeof body['message'] === 'string' && body['message'].trim() !== '') {
      return body['message'];
    }
  }
  return fallback;
}

@Component({
  selector: 'app-event-list',
  imports: [DatePipe],
  template: `
    <h1>Événements à venir</h1>

    @if (error()) {
      <p class="error" role="alert">{{ error() }}</p>
    } @else if (events() === null) {
      <p>Chargement…</p>
    } @else {
      <ul class="cards">
        @for (event of events(); track event.id) {
          @let inscription = getInscription(event.id);
          @let isFull = event.placesRestantes <= 0;
          @let isPending = pendingEventIds().has(event.id);
          @let actionError = actionErrors().get(event.id);

          <li class="card">
            <div class="card-header">
              <h2>{{ event.title }}</h2>
              <div class="badges">
                @if (inscription) {
                  <span class="badge badge-inscrit">Inscrit</span>
                }
                @if (isFull) {
                  <span class="badge badge-complet">Complet</span>
                }
              </div>
            </div>

            <p>{{ event.startsAt | date: 'EEEE d MMMM y, HH:mm' }} · {{ event.location }}</p>
            <p class="muted">
              {{ event.placesRestantes }}
              {{ event.placesRestantes > 1 ? 'places restantes' : 'place restante' }}
              / {{ event.capacity }}
            </p>

            <div class="card-actions">
              @if (inscription) {
                <button
                  type="button"
                  class="secondary"
                  [disabled]="isPending"
                  (click)="cancel(event, inscription)"
                >
                  {{ isPending ? 'Annulation…' : 'Annuler' }}
                </button>
              } @else {
                <button type="button" [disabled]="isPending || isFull" (click)="register(event)">
                  {{ isPending ? 'Inscription…' : "S'inscrire" }}
                </button>
              }
            </div>

            @if (actionError) {
              <p class="error" role="alert">{{ actionError }}</p>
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
  private readonly eventService = inject(EventService);
  private readonly inscriptionService = inject(InscriptionService);

  protected readonly events = signal<EventItem[] | null>(null);
  protected readonly inscriptionsByEventId = signal<Map<number, InscriptionItem>>(new Map());
  protected readonly pendingEventIds = signal<Set<number>>(new Set());
  protected readonly actionErrors = signal<Map<number, string>>(new Map());
  protected readonly error = signal<string | null>(null);

  constructor() {
    this.loadData();
  }

  protected getInscription(eventId: number): InscriptionItem | undefined {
    return this.inscriptionsByEventId().get(eventId);
  }

  protected register(event: EventItem): void {
    this.clearActionError(event.id);
    this.setPending(event.id, true);

    this.inscriptionService.register(event.id).subscribe({
      next: () => {
        this.setPending(event.id, false);
        this.loadData();
      },
      error: (err: unknown) => {
        this.setPending(event.id, false);
        this.setActionError(
          event.id,
          extractApiError(err, "Impossible de s'inscrire à cet événement."),
        );
        this.loadData();
      },
    });
  }

  protected cancel(event: EventItem, inscription: InscriptionItem): void {
    this.clearActionError(event.id);
    this.setPending(event.id, true);

    this.inscriptionService.cancel(inscription.id).subscribe({
      next: () => {
        this.setPending(event.id, false);
        this.loadData();
      },
      error: (err: unknown) => {
        this.setPending(event.id, false);
        this.setActionError(
          event.id,
          extractApiError(err, "Impossible d'annuler cette inscription."),
        );
      },
    });
  }

  private loadData(): void {
    forkJoin({
      events: this.eventService.list(),
      inscriptions: this.inscriptionService.listMine(),
    }).subscribe({
      next: ({ events, inscriptions }) => {
        this.events.set(events);
        const byEvent = new Map<number, InscriptionItem>();
        for (const inscription of inscriptions) {
          if (inscription.statut === 'annulee') {
            continue;
          }
          const eventId = extractEventIdFromIri(inscription.evenement);
          if (eventId !== null) {
            byEvent.set(eventId, inscription);
          }
        }
        this.inscriptionsByEventId.set(byEvent);
      },
      error: () =>
        this.error.set("Impossible de charger les événements. L'API est-elle démarrée ?"),
    });
  }

  private setPending(eventId: number, pending: boolean): void {
    const next = new Set(this.pendingEventIds());
    if (pending) {
      next.add(eventId);
    } else {
      next.delete(eventId);
    }
    this.pendingEventIds.set(next);
  }

  private setActionError(eventId: number, message: string): void {
    const next = new Map(this.actionErrors());
    next.set(eventId, message);
    this.actionErrors.set(next);
  }

  private clearActionError(eventId: number): void {
    if (!this.actionErrors().has(eventId)) {
      return;
    }
    const next = new Map(this.actionErrors());
    next.delete(eventId);
    this.actionErrors.set(next);
  }
}
