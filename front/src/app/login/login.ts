import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService } from '../core/auth.service';

@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule],
  template: `
    <section class="conteneur-connexion" aria-labelledby="titre-connexion">
      <h1 id="titre-connexion">Connexion</h1>
      <p class="sous-titre">Connectez-vous pour consulter les événements et gérer vos places.</p>

      <form [formGroup]="formulaire" (ngSubmit)="soumettre()" class="card login" novalidate>
        <div class="champ-groupe">
          <label for="email">Adresse email</label>
          <input
            id="email"
            type="email"
            formControlName="email"
            autocomplete="username"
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
          <input
            id="password"
            type="password"
            formControlName="password"
            autocomplete="current-password"
            [attr.aria-invalid]="champInvalide('password')"
          />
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

        <p class="muted" style="margin: 0">
          Comptes de démo : user&#64;eventflow.test ou admin&#64;eventflow.test (mot de passe :
          password).
        </p>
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
  protected readonly formulaire = inject(FormBuilder).nonNullable.group({
    email: ['user@eventflow.test', [Validators.required, Validators.email]],
    password: ['', Validators.required],
  });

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
