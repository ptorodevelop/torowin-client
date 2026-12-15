import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { map } from 'rxjs';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

/** Último resultado que la tienda debe mostrar (lo decide cada campaña en el panel). */
export interface LatestResult {
  raffle_name: string;
  lottery_name: string | null;
  winning_number: string;
  drawn_at: string;
  /** Cuándo jugó la lotería, "YYYY-MM-DD HH:mm:ss" en hora de Colombia. */
  played_at: string;
  has_winner: boolean;
  winner_name: string | null;
}

@Injectable({
  providedIn: 'root'
})
export class RaffleService {

  private readonly api = environment.apiUrl;

  constructor(
    private readonly http: HttpClient
  ) {}

  getTickets(): Observable<any> {
    return this.http.get(
      `${this.api}/public/raffles/tickets`
    );
  }

  getLatestResult(): Observable<LatestResult | null> {
    return this.http
      .get<{ data: LatestResult | null }>(`${this.api}/public/raffles/latest-result`)
      .pipe(map(res => res.data ?? null));
  }

  getActiveRaffle(): Observable<any> {
    return this.http.get<any>(
      `${this.api}/public/raffles/active`
    );
  }

  reserveTickets(
    raffleId: number,
    numbers: number[]
  ): Observable<any> {
    return this.http.post(
      `${this.api}/raffles/${raffleId}/tickets/reserve`,
      { numbers }
    );
  }

  createOrder(data: any): Observable<any> {
    return this.http.post(
      `${this.api}/orders`,
      data
    );
  }

  /** Pago manual: instrucciones y estado de la orden (por su referencia UUID). */
  getManualPayment(reference: string): Observable<any> {
    return this.http.get(`${this.api}/orders/${reference}/payment`);
  }

  uploadPaymentProof(reference: string, proof: Blob, fileName: string, paymentMethod: string | null): Observable<any> {
    const body = new FormData();
    body.append('proof', proof, fileName);
    if (paymentMethod) body.append('payment_method', paymentMethod);
    return this.http.post(`${this.api}/orders/${reference}/payment-proof`, body);
  }

  getOrderStatus(orderId: number): Observable<any> {
    return this.http.get(
      `${this.api}/orders/${orderId}/status`
    );
  }

    generateRandomTickets(quantity: number) {
    return this.http.post<any>(
      `${this.api}/public/raffles/tickets/generate-random`,
      { quantity }
    );
  }

}
