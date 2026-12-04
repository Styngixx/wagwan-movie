import { Component, OnInit, inject, signal, computed, PLATFORM_ID } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { Router, RouterLink } from '@angular/router';
import { CourseService } from '../../services/course.service';
import { environment } from '../../../environments/environment';

interface CursoProgresoItem {
  curso_id: string;
  curso_titulo: string;
  categoria: string;
  progreso: number;
  completado: boolean;
  notas: string;
  guardando?: boolean;
  guardadoOk?: boolean;
}

@Component({
  selector: 'app-perfil',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  template: `
    <div class="perfil-wrapper" *ngIf="usuario(); else noSessionView">
      <div class="perfil-topbar">
        <div>
          <span class="mono-kicker">PANEL ACADÉMICO DEL ESTUDIANTE</span>
          <h1>Mi Perfil y Progreso</h1>
        </div>
        <a routerLink="/" class="btn-back-catalog">← Volver al catálogo</a>
      </div>

      <div class="perfil-grid">
        <aside class="perfil-sidebar">
          <div class="student-identity">
            <div class="student-avatar">
              {{ (usuario()?.usuario || usuario()?.nombre_usr || 'U').charAt(0).toUpperCase() }}
            </div>
            <h2>{{ usuario()?.usuario || usuario()?.nombre_usr }}</h2>
            <p class="student-email">{{ usuario()?.email || 'Cuenta verificada' }}</p>
            <span class="role-chip" [class.admin]="usuario()?.rol === 'admin'">
              {{ (usuario()?.rol || 'estudiante').toUpperCase() }}
            </span>
          </div>

          <div class="kpi-strip">
            <div class="kpi-box">
              <strong>{{ cursosCompletados() }}</strong>
              <span>Completados</span>
            </div>
            <div class="kpi-box">
              <strong>{{ cursosEnCurso() }}</strong>
              <span>En curso</span>
            </div>
            <div class="kpi-box">
              <strong>{{ promedioAvance() }}%</strong>
              <span>Avance global</span>
            </div>
          </div>

          <nav class="perfil-nav">
            <button
              type="button"
              [class.active]="tabActiva() === 'avance'"
              (click)="tabActiva.set('avance')">
              <span>01</span> Mi avance y apuntes
            </button>
            <button
              type="button"
              [class.active]="tabActiva() === 'datos'"
              (click)="tabActiva.set('datos')">
              <span>02</span> Editar perfil
            </button>
            <button
              type="button"
              [class.active]="tabActiva() === 'seguridad'"
              (click)="tabActiva.set('seguridad')">
              <span>03</span> Credenciales y clave
            </button>
          </nav>
        </aside>

        <section class="perfil-content">
          <!-- TAB 1: AVANCE ACADÉMICO -->
          <div *ngIf="tabActiva() === 'avance'" class="panel-card">
            <div class="panel-head">
              <div>
                <h3>Rutas y avance por curso</h3>
                <p>Registra tu porcentaje de avance, marca cursos terminados y guarda notas de estudio en Supabase.</p>
              </div>
              <span class="sync-pill">
                <span class="dot"></span> Sincronizado con PostgreSQL
              </span>
            </div>

            <div *ngIf="cargandoPerfil()" class="loading-box">
              Cargando historial académico desde Supabase...
            </div>

            <div *ngIf="!cargandoPerfil() && listaCursosProgreso().length === 0" class="empty-box">
              Aún no hay cursos disponibles en el catálogo.
            </div>

            <div class="courses-progress-list" *ngIf="!cargandoPerfil() && listaCursosProgreso().length > 0">
              <article class="progress-item" *ngFor="let item of listaCursosProgreso()" [class.done]="item.completado">
                <div class="progress-item-top">
                  <div>
                    <span class="cat-tag">{{ item.categoria }}</span>
                    <h4>
                      <a [routerLink]="['/detalle', item.curso_id]">{{ item.curso_titulo }}</a>
                    </h4>
                  </div>
                  <label class="check-complete">
                    <input
                      type="checkbox"
                      [(ngModel)]="item.completado"
                      (change)="onToggleCompletado(item)">
                    <span>{{ item.completado ? 'Completado' : 'Marcar terminado' }}</span>
                  </label>
                </div>

                <div class="slider-row">
                  <input
                    type="range"
                    min="0"
                    max="100"
                    step="5"
                    [(ngModel)]="item.progreso"
                    (input)="onSliderChange(item)">
                  <span class="pct-label">{{ item.progreso }}%</span>
                </div>

                <div class="notes-row">
                  <input
                    type="text"
                    [(ngModel)]="item.notas"
                    placeholder="Apunte rápido (ej. Repasar índices en PostgreSQL / clase 3)...">
                  <button
                    type="button"
                    class="btn-save-progress"
                    [disabled]="item.guardando"
                    (click)="guardarAvanceCurso(item)">
                    {{ item.guardando ? 'Guardando...' : (item.guardadoOk ? '✓ Guardado' : 'Guardar avance') }}
                  </button>
                </div>
              </article>
            </div>
          </div>

          <!-- TAB 2: EDITAR PERFIL -->
          <div *ngIf="tabActiva() === 'datos'" class="panel-card">
            <div class="panel-head">
              <div>
                <h3>Información de la cuenta</h3>
                <p>Actualiza tu nombre de usuario público y tu correo electrónico registrado.</p>
              </div>
            </div>

            <form (ngSubmit)="actualizarPerfil()" class="settings-form">
              <div class="form-field">
                <label for="editUsername">Nombre de usuario</label>
                <input
                  id="editUsername"
                  name="editUsername"
                  type="text"
                  [(ngModel)]="formPerfil.nombre_usr"
                  required>
              </div>

              <div class="form-field">
                <label for="editEmail">Correo electrónico</label>
                <input
                  id="editEmail"
                  name="editEmail"
                  type="email"
                  [(ngModel)]="formPerfil.email"
                  required>
              </div>

              <div *ngIf="msgPerfilError()" class="alert-box error">{{ msgPerfilError() }}</div>
              <div *ngIf="msgPerfilOk()" class="alert-box ok">{{ msgPerfilOk() }}</div>

              <button type="submit" class="btn-primary-action" [disabled]="guardandoPerfil()">
                {{ guardandoPerfil() ? 'Guardando cambios...' : 'Guardar cambios en base de datos' }}
              </button>
            </form>
          </div>

          <!-- TAB 3: CREDENCIALES -->
          <div *ngIf="tabActiva() === 'seguridad'" class="panel-card">
            <div class="panel-head">
              <div>
                <h3>Seguridad y contraseña</h3>
                <p>Tu nueva clave se encripta con bcrypt antes de almacenarse en Supabase.</p>
              </div>
            </div>

            <form (ngSubmit)="actualizarPassword()" class="settings-form">
              <div class="form-field">
                <label for="currPass">Contraseña actual</label>
                <input
                  id="currPass"
                  name="currPass"
                  type="password"
                  [(ngModel)]="formPass.currentPassword"
                  placeholder="Ingresa tu clave actual"
                  required>
              </div>

              <div class="form-field">
                <label for="newPass">Nueva contraseña</label>
                <input
                  id="newPass"
                  name="newPass"
                  type="password"
                  [(ngModel)]="formPass.newPassword"
                  placeholder="Mínimo 4 caracteres"
                  required>
              </div>

              <div class="form-field">
                <label for="confPass">Confirmar nueva contraseña</label>
                <input
                  id="confPass"
                  name="confPass"
                  type="password"
                  [(ngModel)]="formPass.confirmPassword"
                  placeholder="Repite la nueva contraseña"
                  required>
              </div>

              <div *ngIf="msgPassError()" class="alert-box error">{{ msgPassError() }}</div>
              <div *ngIf="msgPassOk()" class="alert-box ok">{{ msgPassOk() }}</div>

              <button type="submit" class="btn-primary-action" [disabled]="guardandoPass()">
                {{ guardandoPass() ? 'Actualizando clave...' : 'Actualizar contraseña' }}
              </button>
            </form>
          </div>
        </section>
      </div>
    </div>

    <ng-template #noSessionView>
      <div class="no-session-box">
        <h2>Inicia sesión para ver tu perfil</h2>
        <p>Necesitas acceder con tu cuenta para gestionar tus datos y guardar el progreso de tus cursos.</p>
        <a routerLink="/" class="btn-primary-action">Ir al inicio</a>
      </div>
    </ng-template>
  `,
  styles: [`
    .perfil-wrapper {
      max-width: 1320px;
      margin: 0 auto;
      padding: 32px 40px 60px;
      min-height: 78vh;
    }

    .perfil-topbar {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      gap: 16px;
      padding-bottom: 22px;
      margin-bottom: 28px;
      border-bottom: 1px solid var(--border-light);
    }

    .mono-kicker {
      display: block;
      font-family: 'JetBrains Mono', monospace;
      font-size: 11.5px;
      font-weight: 700;
      letter-spacing: 0.08em;
      color: var(--accent-blue);
      margin-bottom: 6px;
    }

    .perfil-topbar h1 {
      font-size: 28px;
      font-weight: 800;
      letter-spacing: -0.03em;
      color: var(--text-main);
    }

    .btn-back-catalog {
      font-size: 13.5px;
      font-weight: 600;
      color: var(--text-muted);
      background: var(--bg-secondary);
      border: 1px solid var(--border-light);
      padding: 8px 14px;
      border-radius: 8px;
      transition: all 0.15s ease;
    }

    .btn-back-catalog:hover {
      color: var(--text-main);
      border-color: var(--text-muted);
    }

    .perfil-grid {
      display: grid;
      grid-template-columns: 310px 1fr;
      gap: 28px;
      align-items: start;
    }

    .perfil-sidebar {
      background: var(--bg-secondary);
      border: 1px solid var(--border-light);
      border-radius: 12px;
      padding: 24px;
    }

    .student-identity {
      text-align: center;
      padding-bottom: 20px;
      border-bottom: 1px solid var(--border-light);
    }

    .student-avatar {
      width: 68px;
      height: 68px;
      border-radius: 14px;
      background: var(--accent-blue);
      color: #ffffff;
      font-size: 28px;
      font-weight: 800;
      display: grid;
      place-items: center;
      margin: 0 auto 12px;
    }

    .student-identity h2 {
      font-size: 19px;
      font-weight: 700;
      color: var(--text-main);
      margin-bottom: 4px;
    }

    .student-email {
      font-size: 13px;
      color: var(--text-muted);
      margin-bottom: 12px;
      word-break: break-all;
    }

    .role-chip {
      display: inline-block;
      font-family: 'JetBrains Mono', monospace;
      font-size: 11px;
      font-weight: 700;
      padding: 3px 10px;
      border-radius: 6px;
      background: var(--card-bg);
      border: 1px solid var(--border-light);
      color: var(--text-muted);
    }

    .role-chip.admin {
      color: #fbbf24;
      border-color: rgba(245, 158, 11, 0.35);
      background: rgba(245, 158, 11, 0.1);
    }

    .kpi-strip {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 8px;
      padding: 16px 0;
      border-bottom: 1px solid var(--border-light);
    }

    .kpi-box {
      background: var(--card-bg);
      border: 1px solid var(--border-light);
      border-radius: 8px;
      padding: 10px 6px;
      text-align: center;
    }

    .kpi-box strong {
      display: block;
      font-size: 17px;
      font-weight: 800;
      color: var(--text-main);
      font-family: 'JetBrains Mono', monospace;
    }

    .kpi-box span {
      font-size: 11px;
      color: var(--text-muted);
    }

    .perfil-nav {
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding-top: 16px;
    }

    .perfil-nav button {
      display: flex;
      align-items: center;
      gap: 10px;
      width: 100%;
      text-align: left;
      background: transparent;
      border: 1px solid transparent;
      color: var(--text-muted);
      padding: 10px 12px;
      border-radius: 8px;
      font-size: 13.5px;
      font-weight: 600;
      cursor: pointer;
      transition: all 0.15s ease;
    }

    .perfil-nav button span {
      font-family: 'JetBrains Mono', monospace;
      font-size: 11px;
      opacity: 0.7;
    }

    .perfil-nav button:hover {
      background: var(--card-bg);
      color: var(--text-main);
    }

    .perfil-nav button.active {
      background: var(--card-bg);
      color: var(--text-main);
      border-color: var(--border-light);
    }

    .panel-card {
      background: var(--bg-secondary);
      border: 1px solid var(--border-light);
      border-radius: 12px;
      padding: 28px;
    }

    .panel-head {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      padding-bottom: 20px;
      margin-bottom: 22px;
      border-bottom: 1px solid var(--border-light);
    }

    .panel-head h3 {
      font-size: 19px;
      font-weight: 700;
      color: var(--text-main);
      margin-bottom: 4px;
    }

    .panel-head p {
      font-size: 13.5px;
      color: var(--text-muted);
    }

    .sync-pill {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      font-family: 'JetBrains Mono', monospace;
      font-size: 11px;
      color: #10b981;
      background: rgba(16, 185, 129, 0.1);
      border: 1px solid rgba(16, 185, 129, 0.25);
      padding: 5px 10px;
      border-radius: 999px;
      white-space: nowrap;
    }

    .sync-pill .dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: #10b981;
    }

    .courses-progress-list {
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    .progress-item {
      background: var(--card-bg);
      border: 1px solid var(--border-light);
      border-radius: 10px;
      padding: 18px 20px;
      transition: border-color 0.15s ease;
    }

    .progress-item.done {
      border-color: rgba(16, 185, 129, 0.4);
    }

    .progress-item-top {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 12px;
      margin-bottom: 12px;
    }

    .cat-tag {
      font-family: 'JetBrains Mono', monospace;
      font-size: 11px;
      color: var(--accent-blue);
      font-weight: 600;
    }

    .progress-item-top h4 {
      font-size: 15.5px;
      font-weight: 700;
      margin-top: 2px;
    }

    .progress-item-top h4 a:hover {
      color: var(--accent-blue);
    }

    .check-complete {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      font-size: 12.5px;
      font-weight: 600;
      color: var(--text-muted);
      cursor: pointer;
      user-select: none;
    }

    .check-complete input {
      accent-color: #10b981;
      width: 15px;
      height: 15px;
    }

    .slider-row {
      display: flex;
      align-items: center;
      gap: 14px;
      margin-bottom: 12px;
    }

    .slider-row input[type="range"] {
      flex: 1;
      accent-color: var(--accent-blue);
      cursor: pointer;
    }

    .pct-label {
      font-family: 'JetBrains Mono', monospace;
      font-size: 13px;
      font-weight: 700;
      min-width: 44px;
      text-align: right;
      color: var(--text-main);
    }

    .notes-row {
      display: flex;
      gap: 10px;
    }

    .notes-row input {
      flex: 1;
      background: var(--bg-main);
      border: 1px solid var(--border-light);
      border-radius: 8px;
      padding: 9px 12px;
      font-size: 13px;
      color: var(--text-main);
      outline: none;
    }

    .notes-row input:focus {
      border-color: var(--accent-blue);
    }

    .btn-save-progress {
      background: var(--bg-secondary);
      border: 1px solid var(--border-light);
      color: var(--text-main);
      font-size: 12.5px;
      font-weight: 600;
      padding: 9px 14px;
      border-radius: 8px;
      cursor: pointer;
      white-space: nowrap;
      transition: all 0.15s ease;
    }

    .btn-save-progress:hover:not(:disabled) {
      background: var(--accent-blue);
      border-color: var(--accent-blue);
      color: #ffffff;
    }

    .settings-form {
      max-width: 480px;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }

    .form-field {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .form-field label {
      font-size: 13px;
      font-weight: 600;
      color: var(--text-muted);
    }

    .form-field input {
      background: var(--bg-main);
      border: 1px solid var(--border-light);
      border-radius: 8px;
      padding: 11px 14px;
      font-size: 14px;
      color: var(--text-main);
      outline: none;
    }

    .form-field input:focus {
      border-color: var(--accent-blue);
    }

    .btn-primary-action {
      background: var(--accent-blue);
      color: #ffffff;
      border: none;
      border-radius: 8px;
      padding: 12px 18px;
      font-size: 14px;
      font-weight: 600;
      cursor: pointer;
      width: fit-content;
      transition: background-color 0.15s ease;
    }

    .btn-primary-action:hover:not(:disabled) {
      background: var(--accent-hover);
    }

    .alert-box {
      padding: 10px 14px;
      border-radius: 8px;
      font-size: 13px;
      font-weight: 500;
    }

    .alert-box.error {
      background: rgba(225, 29, 72, 0.12);
      border: 1px solid rgba(225, 29, 72, 0.35);
      color: #fca5a5;
    }

    .alert-box.ok {
      background: rgba(16, 185, 129, 0.12);
      border: 1px solid rgba(16, 185, 129, 0.35);
      color: #6ee7b7;
    }

    .loading-box, .empty-box, .no-session-box {
      padding: 36px;
      text-align: center;
      color: var(--text-muted);
      font-size: 14px;
    }

    .no-session-box {
      max-width: 480px;
      margin: 80px auto;
      background: var(--bg-secondary);
      border: 1px solid var(--border-light);
      border-radius: 12px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 12px;
    }

    @media (max-width: 900px) {
      .perfil-wrapper { padding: 20px 5%; }
      .perfil-grid { grid-template-columns: 1fr; }
      .notes-row { flex-direction: column; }
    }
  `]
})
export class PerfilComponent implements OnInit {
  courseService = inject(CourseService);
  private http = inject(HttpClient);
  private router = inject(Router);
  private platformId = inject(PLATFORM_ID);

  tabActiva = signal<'avance' | 'datos' | 'seguridad'>('avance');
  cargandoPerfil = signal(false);
  listaCursosProgreso = signal<CursoProgresoItem[]>([]);
  usuarioLocal = signal<any>(null);

  guardandoPerfil = signal(false);
  msgPerfilError = signal('');
  msgPerfilOk = signal('');

  guardandoPass = signal(false);
  msgPassError = signal('');
  msgPassOk = signal('');

  formPerfil = {
    nombre_usr: '',
    email: ''
  };

  formPass = {
    currentPassword: '',
    newPassword: '',
    confirmPassword: ''
  };

  usuario = computed(() => (this.courseService.currentUser() as any) || this.usuarioLocal());

  cursosCompletados = computed(() =>
    this.listaCursosProgreso().filter(c => c.completado || c.progreso === 100).length
  );

  cursosEnCurso = computed(() =>
    this.listaCursosProgreso().filter(c => c.progreso > 0 && !c.completado && c.progreso < 100).length
  );

  promedioAvance = computed(() => {
    const lista = this.listaCursosProgreso();
    if (!lista.length) return 0;
    const suma = lista.reduce((acc, item) => acc + Number(item.progreso || 0), 0);
    return Math.round(suma / lista.length);
  });

  ngOnInit(): void {
    if (!isPlatformBrowser(this.platformId)) return;

    let user = this.courseService.currentUser() as any;

    if (!user) {
      try {
        const raw = localStorage.getItem('wagwan_user') || localStorage.getItem('currentUser');
        if (raw) {
          user = JSON.parse(raw);
          this.usuarioLocal.set(user);
          const currentUserSignal = this.courseService.currentUser as any;
          if (typeof currentUserSignal?.set === 'function') {
            currentUserSignal.set(user);
          }
        }
      } catch {
        user = null;
      }
    }

    if (!user) {
      this.router.navigate(['/']);
      return;
    }

    this.formPerfil.nombre_usr = user.usuario || user.nombre_usr || '';
    this.formPerfil.email = user.email || '';

    if (user.id) {
      this.cargarDatosDesdeSupabase(user.id);
    } else {
      this.cargarCatalogoPorDefecto();
    }
  }

  private getApiAuthUrl(): string {
    return `${environment.apiUrl.replace(/\/$/, '')}/auth`;
  }

  private cargarCatalogoPorDefecto(): void {
    const fallback = this.courseService.courses().map(curso => ({
      curso_id: String(curso.id),
      curso_titulo: curso.titulo,
      categoria: curso.genero || 'Curso',
      progreso: 0,
      completado: false,
      notas: ''
    }));
    this.listaCursosProgreso.set(fallback);
  }

  cargarDatosDesdeSupabase(userId: string): void {
    this.cargandoPerfil.set(true);

    this.http.get<any>(`${this.getApiAuthUrl()}/profile/${userId}`).subscribe({
      next: (res) => {
        this.cargandoPerfil.set(false);
        if (res?.user) {
          this.formPerfil.nombre_usr = res.user.nombre_usr;
          this.formPerfil.email = res.user.email;
        }

        const guardados: any[] = res?.progresos || [];
        const mapaGuardados = new Map(guardados.map(p => [String(p.curso_id), p]));
        const cursosCatalogo = this.courseService.courses();

        const combinados: CursoProgresoItem[] = cursosCatalogo.map(curso => {
          const prev = mapaGuardados.get(String(curso.id));
          return {
            curso_id: String(curso.id),
            curso_titulo: curso.titulo,
            categoria: curso.genero || 'Curso',
            progreso: prev ? Number(prev.progreso) : 0,
            completado: prev ? Boolean(prev.completado) : false,
            notas: prev?.notas || ''
          };
        });

        this.listaCursosProgreso.set(combinados);
      },
      error: () => {
        this.cargandoPerfil.set(false);
        this.cargarCatalogoPorDefecto();
      }
    });
  }

  onToggleCompletado(item: CursoProgresoItem): void {
    item.progreso = item.completado ? 100 : 0;
    this.guardarAvanceCurso(item);
  }

  onSliderChange(item: CursoProgresoItem): void {
    item.completado = Number(item.progreso) === 100;
  }

  guardarAvanceCurso(item: CursoProgresoItem): void {
    const user = this.usuario();
    if (!user?.id) return;

    item.guardando = true;
    item.guardadoOk = false;

    this.http.post<any>(`${this.getApiAuthUrl()}/progress`, {
      usuario_id: user.id,
      curso_id: item.curso_id,
      curso_titulo: item.curso_titulo,
      categoria: item.categoria,
      progreso: item.progreso,
      completado: item.completado,
      notas: item.notas
    }).subscribe({
      next: () => {
        item.guardando = false;
        item.guardadoOk = true;
        this.listaCursosProgreso.update(list => [...list]);
        setTimeout(() => { item.guardadoOk = false; }, 2200);
      },
      error: () => {
        item.guardando = false;
      }
    });
  }

  actualizarPerfil(): void {
    const user = this.usuario();
    if (!user?.id) return;

    this.msgPerfilError.set('');
    this.msgPerfilOk.set('');
    this.guardandoPerfil.set(true);

    this.http.put<any>(`${this.getApiAuthUrl()}/profile/${user.id}`, {
      nombre_usr: this.formPerfil.nombre_usr.trim(),
      email: this.formPerfil.email.trim()
    }).subscribe({
      next: (res) => {
        this.guardandoPerfil.set(false);
        this.msgPerfilOk.set(res.message || 'Perfil actualizado.');

        const updatedUser = {
          ...user,
          ...res.user,
          usuario: res.user.nombre_usr
        };

        this.usuarioLocal.set(updatedUser);
        if (res.token) localStorage.setItem('wagwan_token', res.token);
        localStorage.setItem('wagwan_user', JSON.stringify(updatedUser));
        localStorage.setItem('currentUser', JSON.stringify(updatedUser));

        const currentUserSignal = this.courseService.currentUser as any;
        if (typeof currentUserSignal?.set === 'function') {
          currentUserSignal.set(updatedUser);
        }
      },
      error: (err) => {
        this.guardandoPerfil.set(false);
        this.msgPerfilError.set(err?.error?.error || 'No se pudo actualizar el perfil.');
      }
    });
  }

  actualizarPassword(): void {
    const user = this.usuario();
    if (!user?.id) return;

    this.msgPassError.set('');
    this.msgPassOk.set('');

    if (this.formPass.newPassword !== this.formPass.confirmPassword) {
      this.msgPassError.set('Las contraseñas nuevas no coinciden.');
      return;
    }

    this.guardandoPass.set(true);

    this.http.put<any>(`${this.getApiAuthUrl()}/password/${user.id}`, {
      currentPassword: this.formPass.currentPassword,
      newPassword: this.formPass.newPassword
    }).subscribe({
      next: (res) => {
        this.guardandoPass.set(false);
        this.msgPassOk.set(res.message || 'Contraseña actualizada.');
        this.formPass = { currentPassword: '', newPassword: '', confirmPassword: '' };
      },
      error: (err) => {
        this.guardandoPass.set(false);
        this.msgPassError.set(err?.error?.error || 'Error al actualizar la contraseña.');
      }
    });
  }
}