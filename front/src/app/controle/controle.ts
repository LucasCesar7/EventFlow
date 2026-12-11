import { DatePipe } from '@angular/common';
import { Component, ElementRef, inject, OnDestroy, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import jsQR from 'jsqr';
import { concatMap, from } from 'rxjs';
import { ControleService, ResultatScan } from './controle.service';

@Component({
  selector: 'app-controle',
  imports: [DatePipe, FormsModule],
  template: `
    <div class="entete-page">
      <div>
        <h1>Contrôle des billets</h1>
        <p class="sous-titre">
          Scannez le QR code d'un participant avec la caméra ou saisissez son identifiant.
        </p>
      </div>
      <span class="badge" [class.badge-ok]="enLigne()" [class.badge-alerte]="!enLigne()">
        {{ enLigne() ? 'En ligne' : 'Mode hors-ligne' }}
      </span>
    </div>

    @if (controleService.fileEnAttente().length > 0) {
      <div class="banniere banniere-avertissement" role="status">
        <span>
          {{ controleService.fileEnAttente().length }} scan(s) mémorisé(s) hors-ligne en attente de
          synchronisation.
        </span>
        <button
          type="button"
          class="lien-fermer"
          [disabled]="synchronisationEnCours() || !enLigne()"
          (click)="synchroniserFile()"
        >
          {{ synchronisationEnCours() ? 'Synchronisation…' : 'Synchroniser' }}
        </button>
      </div>
    }

    <div class="detail-grille">
      <section class="detail-contenu" aria-label="Scanner QR code">
        <div class="carte-haut">
          <h2 style="margin: 0; font-size: 1.125rem">Caméra</h2>
          @if (cameraActive()) {
            <button
              type="button"
              class="bouton-secondaire bouton-compact"
              (click)="arreterCamera()"
            >
              Arrêter la caméra
            </button>
          } @else {
            <button type="button" class="bouton-compact" (click)="demarrerCamera()">
              Ouvrir la caméra
            </button>
          }
        </div>

        <div class="zone-camera" [class.inactive]="!cameraActive()">
          <video #videoElement playsinline muted class="video-camera"></video>
          <canvas #canvasElement hidden></canvas>
          @if (!cameraActive()) {
            <p class="muted" style="margin: 0">
              Cliquez sur « Ouvrir la caméra » pour scanner un QR code (nécessite HTTPS ou
              localhost).
            </p>
          }
        </div>

        @if (erreurCamera()) {
          <p class="error" role="alert">{{ erreurCamera() }}</p>
        }

        <form (ngSubmit)="validerCodeManuel()" class="champ-groupe" style="margin-top: 8px">
          <label for="code-manuel">Saisie manuelle du code billet (UUID)</label>
          <div style="display: flex; gap: 8px">
            <input
              id="code-manuel"
              type="text"
              name="codeManuel"
              [(ngModel)]="codeManuel"
              placeholder="ex. 550e8400-e29b-41d4-a716-446655440000"
            />
            <button type="submit" [disabled]="enCours() || !codeManuel.trim()">
              {{ enCours() ? 'Vérification…' : 'Valider' }}
            </button>
          </div>
        </form>
      </section>

      <aside class="bloc-reservation" aria-label="Résultat du contrôle">
        <h2 style="margin: 0; font-size: 1.125rem">Dernier scan</h2>

        @if (dernierResultat(); as res) {
          <div
            class="banniere"
            style="margin-bottom: 0; flex-direction: column; align-items: flex-start; gap: 6px"
            [class.banniere-succes]="res.statut === 'valide'"
            [class.banniere-avertissement]="
              res.statut === 'deja_utilise' || res.statut === 'hors_ligne'
            "
            [class.banniere-erreur]="res.statut === 'inconnu' || res.statut === 'erreur'"
            role="status"
          >
            <strong>{{ res.message }}</strong>
            @if (res.evenement) {
              <span>Événement : {{ res.evenement }}</span>
            }
            @if (res.participant) {
              <span>Participant : {{ res.participant }}</span>
            }
            @if (res.utiliseLe) {
              <span class="tabulaire">
                Heure du scan : {{ res.utiliseLe | date: 'dd/MM/yyyy à HH:mm:ss' }}
              </span>
            }
            <span class="muted tabulaire" style="font-size: 0.8rem">Code : {{ res.code }}</span>
          </div>
        } @else {
          <p class="muted" style="margin: 0">Aucun billet scanné pour le moment.</p>
        }

        @if (historique().length > 0) {
          <div style="border-top: 1px solid var(--bordure); padding-top: 12px">
            <span class="info-etiquette">Historique de la session</span>
            <ul class="liste-inscriptions" style="margin-top: 8px; gap: 8px">
              @for (item of historique(); track item.code + (item.utiliseLe ?? '')) {
                <li
                  style="
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    gap: 8px;
                    font-size: 0.85rem;
                  "
                >
                  <span class="tabulaire" style="overflow: hidden; text-overflow: ellipsis">
                    {{ item.participant || item.code }}
                  </span>
                  <span
                    class="badge"
                    [class.badge-ok]="item.statut === 'valide'"
                    [class.badge-alerte]="
                      item.statut === 'deja_utilise' || item.statut === 'hors_ligne'
                    "
                    [class.badge-complet]="item.statut === 'inconnu' || item.statut === 'erreur'"
                  >
                    {{ libelleStatut(item.statut) }}
                  </span>
                </li>
              }
            </ul>
          </div>
        }
      </aside>
    </div>
  `,
})
export class Controle implements OnDestroy {
  protected readonly controleService = inject(ControleService);

  private readonly videoRef = viewChild<ElementRef<HTMLVideoElement>>('videoElement');
  private readonly canvasRef = viewChild<ElementRef<HTMLCanvasElement>>('canvasElement');

  protected readonly cameraActive = signal(false);
  protected readonly erreurCamera = signal<string | null>(null);
  protected readonly enCours = signal(false);
  protected readonly synchronisationEnCours = signal(false);
  protected readonly enLigne = signal(typeof navigator === 'undefined' ? true : navigator.onLine);
  protected readonly dernierResultat = signal<ResultatScan | null>(null);
  protected readonly historique = signal<ResultatScan[]>([]);

  protected codeManuel = '';

  private fluxVideo: MediaStream | null = null;
  private animationId: number | null = null;
  private dernierCodeLu = '';
  private dernierScanTimestamp = 0;

  private readonly surPassageEnLigne = (): void => {
    this.enLigne.set(true);
    if (this.controleService.fileEnAttente().length > 0) {
      this.synchroniserFile();
    }
  };

  private readonly surPassageHorsLigne = (): void => {
    this.enLigne.set(false);
  };

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('online', this.surPassageEnLigne);
      window.addEventListener('offline', this.surPassageHorsLigne);
    }
  }

  ngOnDestroy(): void {
    this.arreterCamera();
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', this.surPassageEnLigne);
      window.removeEventListener('offline', this.surPassageHorsLigne);
    }
  }

  protected async demarrerCamera(): Promise<void> {
    this.erreurCamera.set(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      this.erreurCamera.set("La caméra n'est pas accessible dans ce navigateur.");
      return;
    }

    try {
      this.fluxVideo = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      const video = this.videoRef()?.nativeElement;
      if (!video) {
        return;
      }
      video.srcObject = this.fluxVideo;
      await video.play();
      this.cameraActive.set(true);
      this.boucleAnalyse();
    } catch {
      this.erreurCamera.set("Impossible d'ouvrir la caméra (autorisation refusée ou absente).");
    }
  }

  protected arreterCamera(): void {
    if (this.animationId !== null) {
      cancelAnimationFrame(this.animationId);
      this.animationId = null;
    }
    this.fluxVideo?.getTracks().forEach((piste) => piste.stop());
    this.fluxVideo = null;
    this.cameraActive.set(false);
  }

  protected validerCodeManuel(): void {
    const code = this.codeManuel.trim();
    if (!code) {
      return;
    }
    this.codeManuel = '';
    this.envoyerValidation(code);
  }

  protected synchroniserFile(): void {
    const scans = [...this.controleService.fileEnAttente()];
    if (scans.length === 0) {
      return;
    }

    this.synchronisationEnCours.set(true);
    from(scans)
      .pipe(concatMap((scan) => this.controleService.synchroniserUnScan(scan)))
      .subscribe({
        next: (resultat) => this.enregistrerResultat(resultat),
        complete: () => this.synchronisationEnCours.set(false),
        error: () => this.synchronisationEnCours.set(false),
      });
  }

  protected libelleStatut(statut: ResultatScan['statut']): string {
    switch (statut) {
      case 'valide':
        return 'Valide';
      case 'deja_utilise':
        return 'Déjà utilisé';
      case 'inconnu':
        return 'Inconnu';
      case 'hors_ligne':
        return 'Hors-ligne';
      default:
        return 'Erreur';
    }
  }

  private boucleAnalyse(): void {
    if (!this.cameraActive()) {
      return;
    }

    const video = this.videoRef()?.nativeElement;
    const canvas = this.canvasRef()?.nativeElement;
    if (video && canvas && video.readyState === video.HAVE_ENOUGH_DATA) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const contexte = canvas.getContext('2d', { willReadFrequently: true });
      if (contexte) {
        contexte.drawImage(video, 0, 0, canvas.width, canvas.height);
        const image = contexte.getImageData(0, 0, canvas.width, canvas.height);
        const qr = jsQR(image.data, image.width, image.height);
        if (qr?.data) {
          const maintenant = Date.now();
          // Anti-rebond de 3 secondes sur le même QR code
          if (qr.data !== this.dernierCodeLu || maintenant - this.dernierScanTimestamp > 3000) {
            this.dernierCodeLu = qr.data;
            this.dernierScanTimestamp = maintenant;
            this.envoyerValidation(qr.data);
          }
        }
      }
    }

    this.animationId = requestAnimationFrame(() => this.boucleAnalyse());
  }

  private envoyerValidation(code: string): void {
    this.enCours.set(true);
    this.controleService.validerBillet(code).subscribe({
      next: (resultat) => {
        this.enCours.set(false);
        this.enregistrerResultat(resultat);
      },
      error: () => this.enCours.set(false),
    });
  }

  private enregistrerResultat(resultat: ResultatScan): void {
    this.dernierResultat.set(resultat);
    this.historique.set([resultat, ...this.historique()].slice(0, 15));
  }
}
