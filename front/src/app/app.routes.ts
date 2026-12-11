import { Routes } from '@angular/router';
import { authGuard } from './core/auth.guard';
import { scannerGuard } from './core/scanner.guard';
import { EventDetail } from './events/event-detail';
import { EventList } from './events/event-list';
import { MesInscriptions } from './events/mes-inscriptions';
import { Login } from './login/login';

export const routes: Routes = [
  { path: 'login', component: Login, title: 'Connexion · EventFlow' },
  {
    path: 'events',
    component: EventList,
    canActivate: [authGuard],
    title: 'Événements · EventFlow',
  },
  {
    path: 'events/:id',
    component: EventDetail,
    canActivate: [authGuard],
    title: 'Détail événement · EventFlow',
  },
  {
    path: 'mes-inscriptions',
    component: MesInscriptions,
    canActivate: [authGuard],
    title: 'Mes inscriptions · EventFlow',
  },
  {
    path: 'controle',
    loadComponent: () => import('./controle/controle').then((m) => m.Controle),
    canActivate: [scannerGuard],
    title: 'Contrôle des billets · EventFlow',
  },
  { path: '', pathMatch: 'full', redirectTo: 'events' },
  { path: '**', redirectTo: 'events' },
];
