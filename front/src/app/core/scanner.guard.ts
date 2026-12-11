import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';

export const scannerGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthService);
  const routeur = inject(Router);

  if (!auth.isAuthenticated()) {
    return routeur.createUrlTree(['/login'], { queryParams: { returnUrl: state.url } });
  }

  return auth.isScanner() ? true : routeur.createUrlTree(['/events']);
};
