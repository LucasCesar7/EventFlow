import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { catchError, map, Observable, of } from 'rxjs';

const CLE_FILE_HORS_LIGNE = 'eventflow.scans_en_attente';

export interface ResultatScan {
  statut: 'valide' | 'deja_utilise' | 'inconnu' | 'hors_ligne' | 'erreur';
  message: string;
  code: string;
  utiliseLe?: string;
  evenement?: string;
  participant?: string;
}

export interface ScanEnAttente {
  code: string;
  scanneLe: string;
}

@Injectable({ providedIn: 'root' })
export class ControleService {
  private readonly http = inject(HttpClient);
  private readonly fileSignal = signal<ScanEnAttente[]>(this.lireFileLocale());

  readonly fileEnAttente = this.fileSignal.asReadonly();

  /** Valide un billet auprès de l'API, ou le mémorise en local si le réseau est coupé. */
  validerBillet(code: string, scanneLe?: string): Observable<ResultatScan> {
    const codeNettoye = code.trim();
    const horodatage = scanneLe ?? new Date().toISOString();

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      this.ajouterAFile(codeNettoye, horodatage);
      return of({
        statut: 'hors_ligne',
        message: 'Hors-ligne : scan mémorisé, synchronisation automatique au retour du réseau.',
        code: codeNettoye,
        utiliseLe: horodatage,
      });
    }

    return this.http
      .post<ResultatScan>(`/api/billets/${encodeURIComponent(codeNettoye)}/valider`, {
        scanneLe: horodatage,
      })
      .pipe(
        catchError((err: unknown) => {
          if (err instanceof HttpErrorResponse) {
            // 409 (déjà utilisé) ou 404 (inconnu) : l'API renvoie déjà un ResultatScan JSON
            if (
              (err.status === 409 || err.status === 404) &&
              err.error &&
              typeof err.error === 'object'
            ) {
              return of(err.error as ResultatScan);
            }
            // status === 0 : réseau coupé pendant la requête -> bascule hors-ligne
            if (err.status === 0) {
              this.ajouterAFile(codeNettoye, horodatage);
              return of<ResultatScan>({
                statut: 'hors_ligne',
                message:
                  'Réseau indisponible : scan mémorisé pour synchronisation dès reconnexion.',
                code: codeNettoye,
                utiliseLe: horodatage,
              });
            }
          }
          return of<ResultatScan>({
            statut: 'erreur',
            message: 'Impossible de valider ce billet pour le moment.',
            code: codeNettoye,
          });
        }),
      );
  }

  /** Synchronise un scan en attente et le retire de la file si le serveur répond. */
  synchroniserUnScan(scan: ScanEnAttente): Observable<ResultatScan> {
    return this.validerBillet(scan.code, scan.scanneLe).pipe(
      map((resultat) => {
        if (resultat.statut !== 'hors_ligne' && resultat.statut !== 'erreur') {
          this.retirerDeFile(scan);
        }
        return resultat;
      }),
    );
  }

  private ajouterAFile(code: string, scanneLe: string): void {
    const existants = this.fileSignal();
    if (existants.some((item) => item.code === code)) {
      return;
    }
    const suivante = [...existants, { code, scanneLe }];
    this.sauvegarderFileLocale(suivante);
  }

  private retirerDeFile(scan: ScanEnAttente): void {
    const suivante = this.fileSignal().filter(
      (item) => !(item.code === scan.code && item.scanneLe === scan.scanneLe),
    );
    this.sauvegarderFileLocale(suivante);
  }

  private lireFileLocale(): ScanEnAttente[] {
    try {
      const brut = localStorage.getItem(CLE_FILE_HORS_LIGNE);
      return brut ? (JSON.parse(brut) as ScanEnAttente[]) : [];
    } catch {
      return [];
    }
  }

  private sauvegarderFileLocale(liste: ScanEnAttente[]): void {
    localStorage.setItem(CLE_FILE_HORS_LIGNE, JSON.stringify(liste));
    this.fileSignal.set(liste);
  }
}
