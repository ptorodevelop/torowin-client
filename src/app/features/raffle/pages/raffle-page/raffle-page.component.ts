import { Component, OnInit, inject, signal, effect, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RaffleService } from '../../../../core/services/raffle.service';
import { RaffleHeroComponent } from '../../components/raffle-hero/raffle-hero';
import { EnvelopesService } from '../../../envelopes/services/envelopes-service';
import { Envelope } from '../../../envelopes/models/envelope';
import { RandomGeneratorComponent } from '../../components/random-generator/random-generator';
import { LatestResultBannerComponent } from '../../../../shared/components/latest-result-banner/latest-result-banner';
import { FormBuilder, Validators, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { RealtimeService } from '../../../../core/services/realtime.service';
import { ViewChild } from '@angular/core';

@Component({
  selector: 'app-raffle-page',
   standalone: true,
  imports: [CommonModule, RaffleHeroComponent, ReactiveFormsModule, RandomGeneratorComponent, LatestResultBannerComponent],
  templateUrl: './raffle-page.html',
  styleUrls: ['./raffle-page.css']
})
export class RafflePageComponent implements OnInit {

  selectedEnvelopeId = signal<number | null>(null);
  selectedEnvelope = signal<Envelope | null>(null);
  minTickets = computed(() => this.selectedEnvelope()?.min_tickets ?? 1);
  selectedTicketsCount = signal(0);
  isSelectionValid = computed(() => this.selectedTicketsCount() >= this.minTickets());

  private readonly realtime = inject(RealtimeService);
  tickets = signal<any[]>([]);
  searchTerm = signal('');
  allTickets = signal<any[]>([]);
  /** Número más alto de la rifa (999 en una rifa 000–999): define los dígitos del modo automático. */
  maxTicketNumber = computed(() => this.allTickets().reduce((max, t) => Math.max(max, Number(t.number)), 0));
  filterStatus = signal<'all' | 'available' | 'occupied'>('all');
  notification = signal<string | null>(null);
  mode = signal<'manual' | 'random'>('manual');
  @ViewChild(RandomGeneratorComponent)
  randomComponent?: RandomGeneratorComponent;

  raffleId!: number;
  isModalOpen = false;
  isSuccessOpen = false;
  ticketPrice!: number;
  isProcessing = false;

  private fb = inject(FormBuilder);

  setManualMode() {
  this.mode.set('manual');
  this.selectedTickets.clear();
  this.selectedTicketsCount.set(0);
}

setRandomMode() {
  this.mode.set('random');
  this.selectedTickets.clear();
  this.selectedTicketsCount.set(0);
}

 form = this.fb.group({
    name: [
      '',
      [
        Validators.required,
        Validators.minLength(3),
        Validators.maxLength(80),
        Validators.pattern(/^[a-zA-ZÁÉÍÓÚáéíóúñÑ ]+$/)
      ]
    ],

    phone: [
      '',
      [
        Validators.required,
        Validators.pattern(/^3\d{9}$/)
      ]
    ],

    email: [
      '',
      [
        Validators.required,
        Validators.email,
        Validators.maxLength(120)
      ]
    ],

    document: [
      '',
      [
        Validators.required,
        Validators.pattern(/^\d+$/),   // solo números
        Validators.minLength(6),
        Validators.maxLength(12)
      ]
    ],

    // Permiso expreso para avisos de nuevas campañas (Ley 1581): empieza sin marcar.
    acceptsMarketing: [false]
  });

  /** Datos del comprador como los espera la API. */
  private buyerPayload() {
    const { name, phone, email, document, acceptsMarketing } = this.form.getRawValue();
    return { name, phone, email, document, accepts_marketing: acceptsMarketing === true };
  }

  constructor(
  private readonly raffleService: RaffleService,
  private readonly envelopesService: EnvelopesService,
  private readonly route: ActivatedRoute,
  private readonly router: Router
) {}

  ngOnInit(): void {
  this.route.paramMap.subscribe(params => {
    // El parámetro es el slug del sobre (/sobre/oro); también se aceptan los enlaces viejos por ID (/sobre/1).
    const envelopeParam = params.get('id');
    if (envelopeParam) {
      this.loadTickets();
      this.loadEnvelope(envelopeParam);
    }
  });
}

  selectedTickets = new Map<number, any>();

toggleTicket(ticket: any) {
  if (ticket.status !== 'available') return;

  const num = Number(ticket.number);

  if (this.selectedTickets.has(num)) {
    this.selectedTickets.delete(num);
  } else {
    this.selectedTickets.set(num, ticket);
  }
  this.selectedTicketsCount.set(this.selectedTickets.size);
}

  loadTickets(): void {
  this.raffleService.getTickets().subscribe({
    next: (res: any) => {
      this.tickets.set(res.data.tickets);
      this.allTickets.set(res.data.tickets);
      this.dropUnavailableFromSelection();
      this.ticketPrice = res.data.ticket_price;

      const incomingRaffleId = res.data.raffleId;
      if (incomingRaffleId && incomingRaffleId !== this.raffleId) {
        this.raffleId = incomingRaffleId;
        this.realtime.listenToRaffle(
          this.raffleId,
          (event: any) => this.handleReserved(event),
          (event: any) => this.handleReleased(event),
        );
      }
    },
    error: (err: any) => {
      console.error('Error cargando tickets', err);
    }
  });
}

  get totalPrice(): number {
    // Mismo cálculo que el backend: precio c/u del sobre (con descuento) × cantidad, redondeado al peso.
    const unitPrice = Number(this.selectedEnvelope()?.price ?? this.ticketPrice);
    return Math.round(this.selectedTickets.size * unitPrice);
  }

  openModal() {
  this.isModalOpen = true;
  }

  closeModal() {
    this.isModalOpen = false;
  }

  handleCheckout(event: Event) {
  event.preventDefault();

  if (this.form.invalid || this.isProcessing) {
    this.form.markAllAsTouched();
    return;
  }

  this.isProcessing = true;

  const numbers = Array.from(this.selectedTickets.keys());

  this.raffleService.reserveTickets(this.raffleId, numbers).subscribe({

    next: (reserveRes: any) => {
      if (!reserveRes?.status || !reserveRes?.data?.reservation_token) {
        this.handleReserveConflict(reserveRes);
        return;
      }

      const reservationToken = reserveRes.data.reservation_token;
      
      const payload: any = {
        reservation_token: reservationToken,
        envelope_id: this.selectedEnvelopeId(),
        buyer: this.buyerPayload()
      };

      const partnerCode = localStorage.getItem('partner_code');
      if (partnerCode) {
        payload.partner_code = partnerCode;
      }

      this.raffleService.createOrder(payload).subscribe({

        next: (orderRes: any) => {

  console.log('ORDER RESPONSE →', orderRes);

  const wompiWidget = orderRes.data.wompi_widget;
  const orderId = orderRes.data.id || orderRes.data.order_id || orderRes.data.wompi_widget?.reference;

  if (!orderRes.status) {
    alert(orderRes.message || 'No se pudo crear la orden.');
    this.isProcessing = false;
    this.loadTickets();
    return;
  }

  this.isModalOpen = false;

  // Pago manual: el comprador transfiere y sube el comprobante en /pago/{referencia}.
  if (orderRes.data.payment_provider === 'manual' && orderRes.data.payment_reference) {
    this.selectedTickets.clear();
    this.selectedTicketsCount.set(0);
    this.form.reset();
    this.isProcessing = false;
    this.router.navigate(['/pago', orderRes.data.payment_reference]);
    return;
  }

  if (wompiWidget) {
    
    // Configurar redirectUrl para pagos asíncronos (Transferencia Bancolombia, PSE)
    // Esto asegura que al volver del banco lleguen a la página de resultado.
    // Wompi rechaza (403) un redirect a localhost/127.0.0.1 y el widget queda cargando sin fin;
    // en local (sin https) se omite la redirección y el resultado se maneja al cerrar el widget.
    if (window.location.protocol === 'https:') {
      wompiWidget.redirectUrl = `${window.location.origin}/pago/resultado?ref=${orderId}`;
    } else {
      delete wompiWidget.redirectUrl;
    }

    console.log("Enviando exacto esto a Wompi:", wompiWidget);
    const checkout = new (window as any).WidgetCheckout(wompiWidget);

    checkout.open((result: any) => {
      console.log("🟡 Checkout cerrado", result);

      if (result && result.transaction) {
          console.log('ID Transacción: ', result.transaction.id);
      }

      // ⚠️ AÚN NO sabemos si pagó efectivamente.
      // El webhook lo confirmará

      this.selectedTickets.clear();
      this.selectedTicketsCount.set(0);
      this.form.reset();
      this.loadTickets();

      if (orderId) {
        this.router.navigate(['/pago/resultado'], { queryParams: { ref: orderId } });
      } else {
        console.warn("No se encontró el ID de la orden para redirigir");
      }
    });

    // Desbloqueamos el botón inmediatamente después de abrir el widget.
    // El widget se abre en una capa superior (modal), así que el usuario no puede
    // hacer doble clic, pero si la cierra manualmente sin pagar, el form estará libre.
    this.isProcessing = false;
  } else {
    console.error("Falta la configuración de Wompi Widget en la respuesta");
    alert("No se pudo iniciar el pago, configuración faltante.");
    this.isProcessing = false;
  }
},

        error: (err) => {
          console.error('Error creando orden', err);
          alert('No se pudo crear la orden.');
          this.isProcessing = false;
        }

      });

    },

    error: (err) => {
      console.error('Error reservando tickets', err);
      this.handleReserveConflict(err?.error);
    }

  });
}


  hasError(control: string, error: string): boolean {
    const c = this.form.get(control);
    return !!(c && c.touched && c.hasError(error));
  }

  isInvalid(control: string): boolean {
    const c = this.form.get(control);
    return !!(c && c.touched && c.invalid);
  }

  onSearch(event: Event) {
    const input = event.target as HTMLInputElement;
    const sanitizedValue = input.value.replace(/\D/g, '');
    
    if (input.value !== sanitizedValue) {
      input.value = sanitizedValue;
    }
    
    this.searchTerm.set(sanitizedValue);
  }

filteredTickets = computed(() => {

  const term = this.searchTerm().trim();
  const status = this.filterStatus();
  const tickets = this.allTickets();

  return tickets.filter(ticket => {

    const matchesSearch =
      !term || String(ticket.number).includes(term);

    const matchesStatus =
      status === 'all' ||
      (status === 'available' && ticket.status === 'available') ||
      (status === 'occupied' && ticket.status !== 'available');

    return matchesSearch && matchesStatus;
  });

});

setFilter(status: 'all' | 'available' | 'occupied') {
  this.filterStatus.set(status);
   this.searchTerm.set('');
}

/** Quita de la selección los números que ya no están libres y deja el contador al día. */
private removeFromSelection(numbers: number[]) {
  numbers.forEach(num => this.selectedTickets.delete(num));
  this.selectedTicketsCount.set(this.selectedTickets.size);
  if (this.mode() === 'random' && this.randomComponent) {
    this.randomComponent.handleExternalReserved(numbers);
  }
}

private dropUnavailableFromSelection() {
  const available = new Set(
    this.allTickets().filter(t => t.status === 'available').map(t => Number(t.number))
  );
  const taken = Array.from(this.selectedTickets.keys()).filter(num => !available.has(num));
  if (taken.length > 0) {
    this.removeFromSelection(taken);
  }
}

/** Alguien apartó primero uno de los números: se quitan, se avisa cuáles y cuántos faltan. */
private handleReserveConflict(res: any) {
  const taken = String(res?.data?.numbers ?? '')
    .split(/[^0-9]+/)
    .filter(Boolean)
    .map(Number);

  if (taken.length > 0) {
    this.removeFromSelection(taken);
    this.isModalOpen = false;
    const missing = this.minTickets() - this.selectedTickets.size;
    const list = taken.join(', ');
    this.notification.set(
      (taken.length === 1
        ? `El número ${list} lo apartó otra persona y lo quitamos de tu selección.`
        : `Los números ${list} los apartaron otras personas y los quitamos de tu selección.`)
      + (missing > 0 ? ` Elige ${missing} más para completar tu pack.` : '')
    );
    setTimeout(() => this.notification.set(null), 10000);
  } else {
    alert(res?.message || 'No se pudieron reservar los números.');
  }

  this.loadTickets();
  this.isProcessing = false;
}

private handleReserved(event: any) {

  const updated = this.allTickets().map(ticket => {

    if (event.numbers.includes(Number(ticket.number))) {
      return { ...ticket, status: 'reserved' };
    }

    return ticket;
  });

  this.allTickets.set(updated);

  const removedNumbers: number[] = [];

  event.numbers.forEach((num: number) => {

  let wasSelected = false;

  // 🔹 modo manual
  if (this.selectedTickets.has(num)) {
    this.selectedTickets.delete(num);
    this.selectedTicketsCount.set(this.selectedTickets.size);
    wasSelected = true;
  }

  if (this.mode() === 'random' && this.randomComponent) {

    const existsInSlots = this.randomComponent.slots()
          .some(s => {
            const value = s.finalNumber ?? s.sequence[s.sequence.length - 1];
            return Number(value) === num;
          });

    if (existsInSlots) {
      wasSelected = true;
    }
  }

  if (wasSelected) {
    removedNumbers.push(num);
  }

});

  if (removedNumbers.length > 0) {
    if (removedNumbers.length === 1) {
      this.notification.set(
        `El número ${removedNumbers[0]} fue reservado por otro participante.`
      );
    } else {
      this.notification.set(
        `Los números ${removedNumbers.join(', ')} fueron reservados por otros participantes.`
      );
    }

    setTimeout(() => {
      this.notification.set(null);
    }, 10000);
  }

    if (this.mode() === 'random' && this.randomComponent) {
    this.randomComponent.handleExternalReserved(event.numbers);
  }

}

private handleReleased(event: any) {

  console.log('Liberado →', event);

  const updated = this.allTickets().map(ticket => {

    if (event.numbers.includes(Number(ticket.number))) {
      return { ...ticket, status: 'available' };
    }

    return ticket;
  });

  this.allTickets.set(updated);

}

handleRandomSelection(numbers: number[]) {

  this.selectedTickets.clear();

  numbers.forEach(num => {

    const ticket = this.allTickets()
      .find(t => Number(t.number) === num);

    if (ticket && ticket.status === 'available') {
      this.selectedTickets.set(num, ticket);
    }

  });
  this.selectedTicketsCount.set(this.selectedTickets.size);
}

handleRandomError(msg: string) {
  this.notification.set(msg);
  setTimeout(() => {
    this.notification.set(null);
  }, 4000);
}

  loadEnvelope(param: string) {
    this.envelopesService.getEnvelopes().subscribe({
      next: (envelopes) => {
        const env = envelopes.find(e => e.slug === param)
          ?? envelopes.find(e => String(e.id) === param);
        if (env) {
          this.selectedEnvelope.set(env);
          this.selectedEnvelopeId.set(Number(env.id));
          // Un enlace viejo por ID se muestra con su dirección por slug
          if (env.slug && param !== env.slug) {
            this.router.navigate(['/sobre', env.slug], { replaceUrl: true });
          }
        } else if (envelopes.length > 0) {
          // Si el sobre no existe, lo enviamos al primer sobre disponible (por defecto)
          // Usamos replaceUrl para que la dirección falsa no quede en su historial de navegación
          this.router.navigate(['/sobre', envelopes[0].slug || envelopes[0].id], { replaceUrl: true });
        } else {
          // Si no hay ningún sobre en todo el sistema, lo enviamos al inicio
          this.router.navigate(['/']);
        }
      }
    });
  }


}
