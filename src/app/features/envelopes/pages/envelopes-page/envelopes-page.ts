import { Component, OnInit, ChangeDetectorRef } from '@angular/core';
import { Router, ActivatedRoute } from '@angular/router';
import { EnvelopesService } from '../../services/envelopes-service';
import { Envelope } from '../../models/envelope';
import { Landing } from '../../models/landing';
import { CommonModule } from '@angular/common';
import { LatestResultBannerComponent } from '../../../../shared/components/latest-result-banner/latest-result-banner';

@Component({
  selector: 'app-envelopes-page',
   imports: [CommonModule, LatestResultBannerComponent],
  templateUrl: './envelopes-page.html',
  styleUrl: './envelopes-page.css',
})
export class EnvelopesPage implements OnInit {

  envelopes: Envelope[] = []
  landing!: Landing
  showCollections = false;
  background: string = '';
  color: string = '';

  constructor(
    private readonly router: Router,
    private readonly route: ActivatedRoute,
    private readonly envelopesService: EnvelopesService,
    private readonly cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.route.queryParams.subscribe(params => {
      const ref = params['ref'];
      if (ref) {
        localStorage.setItem('partner_code', ref);
      }
    });

    this.showCollections = this.envelopesService.hasSeenCollections;

    this.loadLanding()

    this.loadEnvelopes()

  }

  loadLanding(): void {

    this.envelopesService.getLanding().subscribe({
      next: (data: Landing) => {
        this.landing = data;
        this.cdr.detectChanges();
      },
      error: (err: Error) => console.error(err)
    })

  }

  loadEnvelopes(): void {

    this.envelopesService.getEnvelopes().subscribe({
      next: (data: Envelope[]) => {
        this.envelopes = data;
        this.cdr.detectChanges();
      },
      error: (err: Error) => console.error(err)
    })

  }


  selectEnvelope(pack: Envelope) {
    this.router.navigate(['/sobre', pack.slug || pack.id]);
  }

  getTotalPrice(pack: Envelope): number {
    // `price` ya viene con el descuento del sobre; se redondea al peso igual que el backend.
    return Math.round(Number(pack.price) * pack.min_tickets);
  }

  getRegularTotal(pack: Envelope): number {
    return Math.round(Number(pack.regular_price ?? pack.price) * pack.min_tickets);
  }



getGradientClass(color: string): string {

  switch (color) {

    case 'amber':
      return 'bg-gradient-gold';

    case 'indigo':
      return 'bg-gradient-indigo';

    case 'emerald':
      return 'bg-gradient-emerald';

    case 'silver':
      return 'bg-gradient-silver';

    case 'bronze':
      return 'bg-gradient-bronze';

    default:
      return 'bg-gradient-indigo';

  }

}

showEnvelopes(): void {

  this.showCollections = true;
  this.envelopesService.hasSeenCollections = true;

  setTimeout(() => {
    document.getElementById('colecciones')?.scrollIntoView({
      behavior: 'smooth'
    });
  }, 50);

}

}
