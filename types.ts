export enum Role {
  SUPER_ADMIN = 'SUPER_ADMIN',
  ADMIN = 'ADMIN'
}

export enum PaymentType {
  CASH = 'Naqd',
  CLICK = 'Click',
  TERMINAL = 'Terminal'
}

export interface User {
  id: string;
  username: string;
  role: Role;
  name: string;
  telegramId?: string;
}

export interface BotAdmin {
  id: string;
  name: string;
  telegramId: string;
}

export interface Teacher {
  id: string;
  name: string;
  subjectIds: string[];
}

export interface Subject {
  id: string;
  name: string;
}

export interface Payment {
  id: string;
  studentName: string;
  amount: number;
  courseId: string;
  courseName: string; // Denormalized for easier display
  month: string;
  note: string;
  adminId: string;
  adminName: string;
  teacherId: string;
  teacherName: string; // Denormalized
  paymentType: PaymentType;
  date: string; // ISO string
}

export interface MonthOption {
  value: string;
  label: string;
}
