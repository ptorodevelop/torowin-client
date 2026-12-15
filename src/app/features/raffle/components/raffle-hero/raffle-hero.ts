import { Component, OnInit, inject, signal, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RaffleService } from '../../../../core/services/raffle.service';

const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto',
  'septiembre', 'octubre', 'noviembre', 'diciembre'];

/**
 * La API envía draw_at como "YYYY-MM-DD HH:mm:ss" en hora de Colombia, sin zona.
 * Se leen los números tal cual (sin new Date sobre la cadena) para que el resultado
 * no dependa de la zona horaria del servidor SSR ni del navegador del visitante.
 */
function parseDrawAt(value?: string | null) {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(value ?? '');
  if (!m) return null;
  const [year, month, day, hour, minute] = m.slice(1).map(Number);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return { year, month, day, hour, minute, weekday };
}

@Component({
  selector: 'app-raffle-hero',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './raffle-hero.html',
  styleUrls: ['./raffle-hero.css']
})
export class RaffleHeroComponent implements OnInit {

  private raffleService = inject(RaffleService);

  raffle = signal<any | null>(null);

  /** "jueves 31 de diciembre, 8:00 p. m." a partir de "2026-12-31 20:00:00". */
  drawLabel(value?: string | null): string {
    const d = parseDrawAt(value);
    if (!d) return value ?? '';
    const hour12 = d.hour % 12 || 12;
    const ampm = d.hour < 12 ? 'a. m.' : 'p. m.';
    const time = `${hour12}:${String(d.minute).padStart(2, '0')} ${ampm}`;
    const label = `${WEEKDAYS[d.weekday]} ${d.day} de ${MONTHS[d.month - 1]}, ${time}`;
    return label.charAt(0).toUpperCase() + label.slice(1);
  }

  /** "31 dic 2026" para la tarjeta de la promoción. */
  drawShort(value?: string | null): string {
    const d = parseDrawAt(value);
    return d ? `${d.day} ${MONTHS[d.month - 1].slice(0, 3)} ${d.year}` : (value ?? '');
  }

  ngOnInit(): void {
    this.loadActiveRaffle();
  }

  private loadActiveRaffle() {
     this.raffleService.getActiveRaffle().subscribe({
      next: (res: any) => this.raffle.set(res.data),
      error: (err) => console.error('Error cargando sobre activo', err)
    });
  }

  @Output() search = new EventEmitter<string>();

onSearch(event: Event) {
  const value = (event.target as HTMLInputElement).value;
  this.search.emit(value);
}
}

