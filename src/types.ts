/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface UserConstraints {
  userName: string;
  serviceType: string;
  maxBudget: number;
  timeSlot: string;
  preferredDate?: string;
  preferredTime?: string;
  location: string;
  address?: string;
  problemDetails?: string;
  vendorPhone?: string;
  preferredLanguages?: string[];
  preferredAccent?: string;
  serviceBasis?: string;
  durationValue?: string;
}

export interface Message {
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: number;
}

export interface NegotiationStatus {
  status: 'Calling' | 'Connected' | 'Negotiating' | 'Approved' | 'Failed' | 'Call Back Later';
  vendor_name?: string;
  vendor_phone?: string;
  final_price?: number;
  appointment_time?: string;
  appointment_date?: string;
  payment_method?: string;
  service_basis?: string;
  duration?: string;
  key_takeaways?: string[];
  vendor_attitude?: string;
  discount?: number;
  reasoning: string;
  next_step?: string;
  detailed_logs?: string[];
  phase?: 'INTRODUCTION' | 'NEGOTIATION' | 'CLOSING' | 'CUSTOMER_SUMMARY';
}
