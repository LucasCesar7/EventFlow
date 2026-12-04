import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { EventList } from './event-list';

describe('EventList', () => {
  let controleurHttp: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [EventList],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    controleurHttp = TestBed.inject(HttpTestingController);
  });

  afterEach(() => controleurHttp.verify());

  it('affiche les places restantes, les badges Inscrit/Complet et les bons boutons', async () => {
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
          placesRestantes: 5,
        },
        {
          id: 2,
          title: 'Atelier vélo',
          description: null,
          startsAt: '2030-01-02T14:00:00+00:00',
          location: 'Parking',
          capacity: 3,
          placesRestantes: 0,
        },
        {
          id: 3,
          title: 'Concert',
          description: null,
          startsAt: '2030-01-03T20:00:00+00:00',
          location: 'Amphi',
          capacity: 50,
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
          statut: 'confirmee',
        },
      ],
    });

    await composant.whenStable();
    composant.detectChanges();

    const cartes = Array.from((composant.nativeElement as HTMLElement).querySelectorAll('li.card'));
    expect(cartes.length).toBe(3);

    expect(cartes[0].textContent).toContain('5 places restantes / 10');
    expect(cartes[0].querySelector('button')?.textContent?.trim()).toBe("S'inscrire");
    expect((cartes[0].querySelector('button') as HTMLButtonElement).disabled).toBe(false);

    expect(cartes[1].textContent).toContain('Complet');
    expect((cartes[1].querySelector('button') as HTMLButtonElement).disabled).toBe(true);

    expect(cartes[2].textContent).toContain('Inscrit');
    expect(cartes[2].querySelector('button')?.textContent?.trim()).toBe('Annuler');
  });

  it("met à jour la liste après inscription et affiche les erreurs d'API", async () => {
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
          placesRestantes: 1,
        },
      ],
    });
    controleurHttp.expectOne('/api/inscriptions').flush({ totalItems: 0, member: [] });

    await composant.whenStable();
    composant.detectChanges();

    // Clic sur "S'inscrire" -> erreur 409 simulée
    const boutonInscription = (composant.nativeElement as HTMLElement).querySelector(
      'li.card button',
    ) as HTMLButtonElement;
    boutonInscription.click();

    const requetePost = controleurHttp.expectOne('/api/events/1/inscriptions');
    expect(requetePost.request.method).toBe('POST');
    requetePost.flush(
      { detail: 'Cet événement est complet.' },
      { status: 409, statusText: 'Conflict' },
    );

    // Rechargement automatique après l'erreur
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
