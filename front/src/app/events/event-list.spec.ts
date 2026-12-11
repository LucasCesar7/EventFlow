import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { EventList } from './event-list';

describe('EventList', () => {
  let controleurHttp: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [EventList],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    controleurHttp = TestBed.inject(HttpTestingController);
  });

  afterEach(() => controleurHttp.verify());

  it('affiche les places restantes, les prix, les badges et un seul bouton par carte', async () => {
    const composant = TestBed.createComponent(EventList);
    composant.detectChanges();

    controleurHttp.expectOne('/api/events').flush({
      totalItems: 3,
      member: [
        {
          id: 1,
          title: 'Soirée jeux',
          description: null,
          startsAt: '2030-01-01T19:00:00+00:00',
          location: 'Salle A',
          capacity: 10,
          prixCentimes: 0,
          placesRestantes: 5,
        },
        {
          id: 2,
          title: 'Atelier vélo',
          description: null,
          startsAt: '2030-01-02T14:00:00+00:00',
          location: 'Parking',
          capacity: 3,
          prixCentimes: 0,
          placesRestantes: 0,
        },
        {
          id: 3,
          title: 'Concert',
          description: null,
          startsAt: '2030-01-03T20:00:00+00:00',
          location: 'Amphi',
          capacity: 50,
          prixCentimes: 1500,
          placesRestantes: 12,
        },
      ],
    });
    controleurHttp.expectOne('/api/inscriptions').flush({
      totalItems: 1,
      member: [
        {
          id: 99,
          evenement: '/api/events/3',
          dateInscription: '2026-12-04T10:00:00+00:00',
          statut: 'payee',
        },
      ],
    });

    await composant.whenStable();
    composant.detectChanges();

    const cartes = Array.from((composant.nativeElement as HTMLElement).querySelectorAll('li.card'));
    expect(cartes.length).toBe(3);

    expect(cartes[0].textContent).toContain('Gratuit');
    expect(cartes[0].textContent).toContain('5 places restantes / 10');
    expect(cartes[0].querySelector('button')?.textContent?.trim()).toBe("S'inscrire");

    expect(cartes[1].textContent).toContain('Complet');
    expect((cartes[1].querySelector('button') as HTMLButtonElement).disabled).toBe(true);

    expect(cartes[2].textContent).toContain('Payée');
    expect(cartes[2].querySelector('button')?.textContent?.trim()).toBe('Annuler');
    expect(cartes[2].querySelector('a.lien-detail')?.textContent?.trim()).toBe('Détails et billet');
  });

  it("filtre les événements par recherche et affiche l'état vide avec réinitialisation", async () => {
    const composant = TestBed.createComponent(EventList);
    composant.detectChanges();

    controleurHttp.expectOne('/api/events').flush({
      totalItems: 2,
      member: [
        {
          id: 1,
          title: 'Soirée jeux',
          description: null,
          startsAt: '2030-01-01T19:00:00+00:00',
          location: 'Salle A',
          capacity: 10,
          prixCentimes: 0,
          placesRestantes: 5,
        },
        {
          id: 2,
          title: 'Concert',
          description: null,
          startsAt: '2030-01-03T20:00:00+00:00',
          location: 'Amphi',
          capacity: 50,
          prixCentimes: 1500,
          placesRestantes: 12,
        },
      ],
    });
    controleurHttp.expectOne('/api/inscriptions').flush({ totalItems: 0, member: [] });

    await composant.whenStable();
    composant.detectChanges();

    const el = composant.nativeElement as HTMLElement;
    const champRecherche = el.querySelector('#filtre-recherche') as HTMLInputElement;
    champRecherche.value = 'introuvable';
    champRecherche.dispatchEvent(new Event('input'));
    composant.detectChanges();

    expect(el.querySelectorAll('li.card').length).toBe(0);
    expect(el.querySelector('.etat-vide')?.textContent).toContain(
      'Aucun événement pour ces critères',
    );

    (el.querySelector('.etat-vide button') as HTMLButtonElement).click();
    composant.detectChanges();
    expect(el.querySelectorAll('li.card').length).toBe(2);
  });

  it("redirige vers l'URL Stripe Checkout pour un événement payant", async () => {
    const composant = TestBed.createComponent(EventList);
    const espionRedirection = vi
      .spyOn(
        composant.componentInstance as unknown as { redirigerVersPaiement: (url: string) => void },
        'redirigerVersPaiement',
      )
      .mockImplementation(() => undefined);

    composant.detectChanges();

    controleurHttp.expectOne('/api/events').flush({
      totalItems: 1,
      member: [
        {
          id: 2,
          title: 'Concert',
          description: null,
          startsAt: '2030-01-03T20:00:00+00:00',
          location: 'Amphi',
          capacity: 50,
          prixCentimes: 1500,
          placesRestantes: 10,
        },
      ],
    });
    controleurHttp.expectOne('/api/inscriptions').flush({ totalItems: 0, member: [] });

    await composant.whenStable();
    composant.detectChanges();

    const boutonPayer = (composant.nativeElement as HTMLElement).querySelector(
      'li.card button',
    ) as HTMLButtonElement;
    expect(boutonPayer.textContent).toContain('Payer');
    boutonPayer.click();

    const requetePost = controleurHttp.expectOne('/api/events/2/inscriptions');
    expect(requetePost.request.method).toBe('POST');
    requetePost.flush({
      id: 42,
      evenement: '/api/events/2',
      dateInscription: '2026-12-04T10:00:00+00:00',
      statut: 'en_attente_paiement',
      urlPaiement: 'https://checkout.stripe.com/c/pay/cs_test_123',
    });

    expect(espionRedirection).toHaveBeenCalledWith('https://checkout.stripe.com/c/pay/cs_test_123');
  });

  it("affiche les erreurs d'API de manière lisible", async () => {
    const composant = TestBed.createComponent(EventList);
    composant.detectChanges();

    controleurHttp.expectOne('/api/events').flush({
      totalItems: 1,
      member: [
        {
          id: 1,
          title: 'Atelier vélo',
          description: null,
          startsAt: '2030-01-02T14:00:00+00:00',
          location: 'Parking',
          capacity: 3,
          prixCentimes: 0,
          placesRestantes: 1,
        },
      ],
    });
    controleurHttp.expectOne('/api/inscriptions').flush({ totalItems: 0, member: [] });

    await composant.whenStable();
    composant.detectChanges();

    const boutonInscription = (composant.nativeElement as HTMLElement).querySelector(
      'li.card button',
    ) as HTMLButtonElement;
    boutonInscription.click();

    const requetePost = controleurHttp.expectOne('/api/events/1/inscriptions');
    requetePost.flush(
      { detail: 'Cet événement est complet.' },
      { status: 409, statusText: 'Conflict' },
    );

    controleurHttp.expectOne('/api/events').flush({
      totalItems: 1,
      member: [
        {
          id: 1,
          title: 'Atelier vélo',
          description: null,
          startsAt: '2030-01-02T14:00:00+00:00',
          location: 'Parking',
          capacity: 3,
          prixCentimes: 0,
          placesRestantes: 0,
        },
      ],
    });
    controleurHttp.expectOne('/api/inscriptions').flush({ totalItems: 0, member: [] });

    await composant.whenStable();
    composant.detectChanges();

    const element = composant.nativeElement as HTMLElement;
    expect(element.querySelector('.error')?.textContent).toContain('Cet événement est complet.');
    expect(element.textContent).toContain('Complet');
  });
});
