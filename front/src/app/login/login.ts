import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService } from '../core/auth.service';

@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule],
  template: `
    <section class="page-connexion" aria-labelledby="titre-connexion">
      <div class="connexion-panneau-info">
        <div>
          <span class="connexion-etiquette">EventFlow · Billetterie</span>
          <h1 id="titre-connexion">Accédez aux événements et à vos billets</h1>
          <p class="connexion-intro">
            Connectez-vous avec votre compte membre pour réserver une place, suivre vos inscriptions
            et télécharger vos billets PDF.
          </p>

          <ul class="connexion-points">
            <li>
              <svg class="icone-svg" viewBox="0 0 24 24" aria-hidden="true">
                <rect x="3" y="4" width="18" height="18" rx="2" />
                <path d="M16 2v4M8 2v4M3 10h18" />
              </svg>
              <span>Places disponibles mises à jour en temps réel</span>
            </li>
            <li>
              <svg class="icone-svg" viewBox="0 0 24 24" aria-hidden="true">
                <rect x="2" y="5" width="20" height="14" rx="2" />
                <path d="M2 10h20" />
              </svg>
              <span>Paiement en ligne sécurisé pour les événements payants</span>
            </li>
            <li>
              <svg class="icone-svg" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                <path d="M14 2v6h6M9 15h6M9 11h3" />
              </svg>
              <span>Billet PDF avec QR code envoyé par mail et téléchargeable</span>
            </li>
          </ul>
        </div>

        <div class="connexion-demo">
          <span class="info-etiquette">Comptes de démonstration</span>
          <div class="connexion-demo-boutons">
            <button
              type="button"
              class="bouton-secondaire bouton-compact"
              (click)="remplirCompteDemo('user@eventflow.test')"
            >
              Remplir Membre
            </button>
            <button
              type="button"
              class="bouton-secondaire bouton-compact"
              (click)="remplirCompteDemo('admin@eventflow.test')"
            >
              Remplir Admin
            </button>
            <button
              type="button"
              class="bouton-secondaire bouton-compact"
              (click)="remplirCompteDemo('scanner@eventflow.test')"
            >
              Remplir Scanner
            </button>
          </div>
        </div>
      </div>

      <form
        [formGroup]="formulaire"
        (ngSubmit)="soumettre()"
        class="connexion-carte login"
        novalidate
      >
        <div>
          <h2 class="connexion-carte-titre">Connexion</h2>
          <p class="muted" style="margin: 4px 0 0">Renseignez vos identifiants pour continuer.</p>
        </div>

        <div class="champ-groupe">
          <label for="email">Adresse email</label>
          <input
            id="email"
            type="email"
            formControlName="email"
            autocomplete="username"
            placeholder="prenom@eventflow.test"
            [attr.aria-invalid]="champInvalide('email')"
          />
          @if (champInvalide('email')) {
            <p class="champ-erreur" role="alert">
              @if (formulaire.controls.email.hasError('required')) {
                L'adresse email est obligatoire.
              } @else {
                Veuillez saisir une adresse email valide.
              }
            </p>
          }
        </div>

        <div class="champ-groupe">
          <label for="password">Mot de passe</label>
          <div class="champ-mot-de-passe">
            <input
              id="password"
              [type]="motDePasseVisible() ? 'text' : 'password'"
              formControlName="password"
              autocomplete="current-password"
              [attr.aria-invalid]="champInvalide('password')"
            />
            <button
              type="button"
              class="bouton-oeil"
              [attr.aria-label]="
                motDePasseVisible() ? 'Masquer le mot de passe' : 'Afficher le mot de passe'
              "
              (click)="motDePasseVisible.set(!motDePasseVisible())"
            >
              @if (motDePasseVisible()) {
                <svg class="icone-svg" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    d="M17.94 17.94A10.94 10.94 0 0 1 12 20c-7 0-11-8-11-8a21.77 21.77 0 0 1 5.06-5.94"
                  />
                  <path
                    d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"
                  />
                  <path d="M1 1l22 22" />
                </svg>
              } @else {
                <svg class="icone-svg" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
              }
            </button>
          </div>
          @if (champInvalide('password')) {
            <p class="champ-erreur" role="alert">Le mot de passe est obligatoire.</p>
          }
        </div>

        @if (erreur()) {
          <div class="banniere banniere-erreur" role="alert" style="margin-bottom: 0">
            <span>{{ erreur() }}</span>
          </div>
        }

        <button type="submit" class="bouton-pleine-largeur" [disabled]="chargement()">
          {{ chargement() ? 'Connexion en cours…' : 'Se connecter' }}
        </button>
      </form>
    </section>
  `,
})
export class Login {
  private readonly auth = inject(AuthService);
  private readonly routeur = inject(Router);
  private readonly routeActive = inject(ActivatedRoute);

  protected readonly chargement = signal(false);
  protected readonly erreur = signal<string | null>(null);
  protected readonly motDePasseVisible = signal(false);

  protected readonly formulaire = inject(FormBuilder).nonNullable.group({
    email: ['user@eventflow.test', [Validators.required, Validators.email]],
    password: ['', Validators.required],
  });

  protected remplirCompteDemo(email: string): void {
    this.formulaire.setValue({ email, password: 'password' });
    this.erreur.set(null);
  }

  protected champInvalide(nom: 'email' | 'password'): boolean {
    const controle = this.formulaire.controls[nom];
    return controle.invalid && (controle.touched || controle.dirty);
  }

  protected soumettre(): void {
    if (this.formulaire.invalid) {
      this.formulaire.markAllAsTouched();
      return;
    }

    const { email, password } = this.formulaire.getRawValue();
    this.chargement.set(true);
    this.erreur.set(null);

    this.auth.login(email, password).subscribe({
      next: () => {
        const urlRetour = this.routeActive.snapshot.queryParamMap.get('returnUrl') ?? '/events';
        void this.routeur.navigateByUrl(urlRetour);
      },
      error: (err: { status?: number }) => {
        this.chargement.set(false);
        this.erreur.set(
          err.status === 401
            ? 'Email ou mot de passe incorrect.'
            : "Impossible de joindre le serveur. Vérifiez que l'API est démarrée.",
        );
      },
    });
  }
}
