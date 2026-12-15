import { Component, inject, Output, signal, EventEmitter, OnInit, Input, OnChanges, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RaffleService } from '../../../../core/services/raffle.service';

@Component({
  selector: 'app-random-generator',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './random-generator.html',
  styleUrl: './random-generator.css',
})
export class RandomGeneratorComponent implements OnInit, OnChanges {

  private readonly raffleService = inject(RaffleService);

  @Output() numbersGenerated = new EventEmitter<number[]>();

  @Input() maxNumber = 1;
  @Input() initialCount = 3;
  digits = 1;

  slots = signal<any[]>([]);
  slotCount = signal(3);

  ngOnInit() {
    this.digits = String(this.maxNumber).length;
    this.slotCount.set(this.initialCount);

    const initialSlots = [];

    for (let i = 0; i < this.slotCount(); i++) {
      initialSlots.push(this.createSlot(i));
    }

    this.slots.set(initialSlots);
  }

  ngOnChanges(changes: SimpleChanges) {
    // maxNumber es el número más alto de la rifa (p. ej. 999 → 3 dígitos); puede llegar después de cargar las boletas.
    if (changes['maxNumber']) {
      this.digits = String(this.maxNumber).length;
    }
    if (changes['initialCount'] && !changes['initialCount'].firstChange) {
      this.slotCount.set(this.initialCount);
      const current = this.slots();
      if (this.initialCount > current.length) {
        const newSlots = [...current];
        for (let i = current.length; i < this.initialCount; i++) {
          newSlots.push(this.createSlot(i));
        }
        this.slots.set(newSlots);
      } else {
        this.slots.set(current.slice(0, this.initialCount));
      }
    }
  }

  formatNumber(num: number): string {
    return num.toString().padStart(this.digits, '0');
  }

  createSlot(id: number) {
    return {
      id,
      locked: false,
      sequence: [this.formatNumber(0)],
      transform: 'translateY(0)',
      transition: 'none'
    };
  }

 spin() {

  const unlocked = this.slots().filter(s => !s.locked);
  if (unlocked.length === 0) return;

  const fake = this.slots().map(slot => {

    if (slot.locked) return slot;

    const sequence = [
      this.formatNumber(0),
      ...Array.from({ length: 30 }).map(() =>
        this.formatNumber(
          Math.floor(Math.random() * this.maxNumber) + 1
        )
      )
    ];

    return {
      ...slot,
      sequence,
      transform: 'translateY(0)',
      transition: 'none'
    };
  });

  this.slots.set(fake);

  this.raffleService.generateRandomTickets(unlocked.length)
    .subscribe({
      next: res => {

      if (!res.status) {
        alert(res.message || 'No se pudieron generar los números. El sobre podría estar cerrado.');
        this.slots.set(this.slots().map(s => s.locked ? s : this.createSlot(s.id)));
        return;
      }

      const tickets = res.data.tickets;

      let index = 0;

      const updated = this.slots().map(slot => {

        if (slot.locked) return slot;

        const finalNumber = this.formatNumber(
          Number(tickets[index].number)
        );

        const sequence = [...slot.sequence, finalNumber];

        const finalY = (sequence.length - 1) * 120;

        index++;

        return {
          ...slot,
          sequence,
          transform: 'translateY(0)',
          transition: 'none',
          finalY,
          finalNumber
        };
      });

      this.slots.set(updated);

      requestAnimationFrame(() => {
        requestAnimationFrame(() => {

          this.slots.set(
            this.slots().map((slot, i) => {

              if (slot.locked) return slot;

              return {
                ...slot,
                transition: `transform ${2.5 + (i * 0.2)}s cubic-bezier(0.15,0,0.15,1)`,
                transform: `translateY(-${slot.finalY}px)`
              };
            })
          );

        });
      });

    },
    error: err => {
      alert('Error conectando con el servidor.');
      this.slots.set(this.slots().map(s => s.locked ? s : this.createSlot(s.id)));
    }
  });
  }

  @Output() onError = new EventEmitter<string>();

  toggleLock(id: number) {
    const slot = this.slots().find(s => s.id === id);
    if (!slot) return;

    // Sin girar, la secuencia solo tiene el marcador inicial; el 000 es un número válido de la rifa.
    if (slot.sequence.length <= 1) {
      this.onError.emit('¡Gira la fortuna primero para obtener un número!');
      return; 
    }

    const updated = this.slots().map(s =>
      s.id === id ? { ...s, locked: !s.locked } : s
    );

    this.slots.set(updated);

    this.emitSelected();
  }

  /** Ya giró: la secuencia tiene más que el marcador inicial. */
  private hasNumber(slot: { sequence: string[] }): boolean {
    return slot.sequence.length > 1;
  }

  /** Hay números que ya salieron y todavía no están fijados. */
  canLockAll(): boolean {
    return this.slots().some(s => !s.locked && this.hasNumber(s));
  }

  /** Fija de una vez todos los números que salieron, para no tocarlos uno por uno. */
  lockAll() {
    if (!this.canLockAll()) {
      this.onError.emit('¡Gira la fortuna primero para obtener tus números!');
      return;
    }

    this.slots.set(this.slots().map(s => (this.hasNumber(s) ? { ...s, locked: true } : s)));
    this.emitSelected();
  }

  emitSelected() {
    const selected = this.slots()
      .filter(s => s.locked)
      .map(s => Number(s.sequence[s.sequence.length - 1]));

    this.numbersGenerated.emit(selected);
  }

  changeCount(delta: number) {
    let count = this.slotCount() + delta;
    
    const lockedCount = this.slots().filter(s => s.locked).length;
    const minAllowed = Math.max(this.initialCount, lockedCount, 1);
    const maxAllowed = Math.max(minAllowed + 10, 30); // Permitir suficientes slots

    count = Math.max(minAllowed, Math.min(maxAllowed, count));

    this.slotCount.set(count);

    const current = this.slots();

    if (count > current.length) {
      const newSlots = [...current];
      for (let i = current.length; i < count; i++) {
        newSlots.push(this.createSlot(i));
      }
      this.slots.set(newSlots);
    } else if (count < current.length) {
      this.slots.set(current.slice(0, count));
      this.emitSelected();
    }
  }

  resetLocks() {
    this.slots.set(
      this.slots().map(s => ({ ...s, locked: false }))
    );

    this.emitSelected();
  }


  handleExternalReserved(numbers: number[]) {

  const updated = this.slots().map(slot => {

    const currentNumber = Number(
      slot.sequence[slot.sequence.length - 1]
    );

    if (numbers.includes(currentNumber)) {
      return this.createSlot(slot.id);
    }

    return slot;
  });

  this.slots.set(updated);

  this.emitSelected();
}
}
