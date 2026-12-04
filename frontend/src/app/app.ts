import { Component, inject, signal, computed, HostListener, PLATFORM_ID } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { Router, NavigationEnd, RouterOutlet, RouterLink, RouterLinkActive } from '@angular/router';
import { filter } from 'rxjs/operators';
import { CourseService } from './services/course.service';
import { environment } from '../environments/environment';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './app.html',
  styleUrl: './app.scss'
})
export class App {
  courseService = inject(CourseService);
  private router = inject(Router);
  private http = inject(HttpClient);
  private platformId = inject(PLATFORM_ID);

  mobileOpen = signal(false);
  authModalOpen = signal(false);
  authMode = signal<'login' | 'register'>('login');
  authError = signal('');
  authLoading = signal(false);
  searchQuery = signal('');
  isAdminRoute = signal(false);

  authUsuario = '';
  authEmail = '';
  authPassword = '';

  constructor() {
    this.restaurarSesionLocal();

    this.router.events
      .pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd))
      .subscribe((event: NavigationEnd) => {
        this.isAdminRoute.set(event.urlAfterRedirects.startsWith('/admin'));
        this.mobileOpen.set(false);
      });
  }

  private restaurarSesionLocal(): void {
    if (!isPlatformBrowser(this.platformId)) return;

    try {
      const raw = localStorage.getItem('wagwan_user') || localStorage.getItem('currentUser');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && (parsed.usuario || parsed.nombre_usr)) {
          const userData = {
            ...parsed,
            usuario: parsed.usuario || parsed.nombre_usr
          };
          const currentUserSignal = this.courseService.currentUser as any;
          if (typeof currentUserSignal?.set === 'function') {
            currentUserSignal.set(userData);
          }
        }
      }
    } catch {
      // Ignorar si localStorage está corrupto
    }
  }

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    if (this.authModalOpen()) {
      this.closeAuth();
    }
  }

  searchResults = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    if (!q) return [];
    return this.courseService.courses().filter(c =>
      c.titulo.toLowerCase().includes(q) || c.genero.toLowerCase().includes(q)
    );
  });

  openAuth(mode: 'login' | 'register'): void {
    this.authMode.set(mode);
    this.authError.set('');
    this.authModalOpen.set(true);
  }

  closeAuth(): void {
    this.authModalOpen.set(false);
    this.authError.set('');
  }

  logoutUser(): void {
    if (isPlatformBrowser(this.platformId)) {
      localStorage.removeItem('wagwan_token');
      localStorage.removeItem('wagwan_user');
      localStorage.removeItem('currentUser');
    }
    this.courseService.logout();
    this.router.navigate(['/']);
  }

  submitAuth(): void {
    if (this.authLoading()) return;
    this.authError.set('');

    const usuario = this.authUsuario.trim();
    const email = this.authEmail.trim();
    const password = this.authPassword.trim();
    const apiBase = `${environment.apiUrl.replace(/\/$/, '')}/auth`;

    if (this.authMode() === 'register') {
      if (!usuario || !email || !password) {
        this.authError.set('Completa tu usuario, correo electrónico y contraseña.');
        return;
      }

      this.authLoading.set(true);
      this.http.post<any>(`${apiBase}/register`, {
        nombre_usr: usuario,
        email,
        password: this.authPassword
      }).subscribe({
        next: (res) => this.finalizarAutenticacion(res),
        error: (err) => {
          this.authLoading.set(false);
          this.authError.set(err?.error?.error || err?.error?.message || 'No se pudo crear la cuenta.');
        }
      });
    } else {
      if (!usuario || !password) {
        this.authError.set('Ingresa tu usuario o correo y tu contraseña.');
        return;
      }

      this.authLoading.set(true);
      this.http.post<any>(`${apiBase}/login`, {
        identificador: usuario,
        password: this.authPassword
      }).subscribe({
        next: (res) => this.finalizarAutenticacion(res),
        error: (err) => {
          this.authLoading.set(false);
          this.authError.set(err?.error?.error || err?.error?.message || 'Usuario o contraseña incorrectos.');
        }
      });
    }
  }

  private finalizarAutenticacion(res: any): void {
    this.authLoading.set(false);

    if (!res?.user) {
      this.authError.set('Respuesta inválida del servidor.');
      return;
    }

    const userData = {
      ...res.user,
      usuario: res.user.nombre_usr || res.user.usuario
    };

    if (isPlatformBrowser(this.platformId)) {
      if (res.token) {
        localStorage.setItem('wagwan_token', res.token);
      }
      localStorage.setItem('wagwan_user', JSON.stringify(userData));
      localStorage.setItem('currentUser', JSON.stringify(userData));
    }

    const currentUserSignal = this.courseService.currentUser as any;
    if (typeof currentUserSignal?.set === 'function') {
      currentUserSignal.set(userData);
    }

    this.authModalOpen.set(false);
    this.authUsuario = '';
    this.authEmail = '';
    this.authPassword = '';
  }
}