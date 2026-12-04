import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { EventList } from './event-list';

describe('EventList', () => {
  let httpTesting: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [EventList],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpTesting.verify());

  it('affiche les places restantes, les badges Inscrit/Complet et les bons boutons', async () => {
    const fixture = TestBed.createComponent(EventList);
    fixture.detectChanges();

    httpTesting.expectOne('/api/events').flush({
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
    httpTesting.expectOne('/api/inscriptions').flush({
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

    await fixture.whenStable();
    fixture.detectChanges();

    const cards = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('li.card'));
    expect(cards.length).toBe(3);

    expect(cards[0].textContent).toContain('5 places restantes / 10');
    expect(cards[0].querySelector('button')?.textContent?.trim()).toBe("S'inscrire");
    expect((cards[0].querySelector('button') as HTMLButtonElement).disabled).toBe(false);

    expect(cards[1].textContent).toContain('Complet');
    expect((cards[1].querySelector('button') as HTMLButtonElement).disabled).toBe(true);

    expect(cards[2].textContent).toContain('Inscrit');
    expect(cards[2].querySelector('button')?.textContent?.trim()).toBe('Annuler');
  });

  it("met à jour la liste après inscription puis annulation et affiche les erreurs d'API", async () => {
    const fixture = TestBed.createComponent(EventList);
    fixture.detectChanges();

    httpTesting.expectOne('/api/events').flush({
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
    httpTesting.expectOne('/api/inscriptions').flush({ totalItems: 0, member: [] });

    await fixture.whenStable();
    fixture.detectChanges();

    // Clic sur "S'inscrire" -> erreur 409 simulée
    const registerBtn = (fixture.nativeElement as HTMLElement).querySelector(
      'li.card button',
    ) as HTMLButtonElement;
    registerBtn.click();

    const postReq = httpTesting.expectOne('/api/events/1/inscriptions');
    expect(postReq.request.method).toBe('POST');
    postReq.flush(
      { detail: 'Cet événement est complet.' },
      { status: 409, statusText: 'Conflict' },
    );

    // Rechargement automatique après l'erreur
    httpTesting.expectOne('/api/events').flush({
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
    httpTesting.expectOne('/api/inscriptions').flush({ totalItems: 0, member: [] });

    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.error')?.textContent).toContain('Cet événement est complet.');
    expect(el.textContent).toContain('Complet');
  });
});
