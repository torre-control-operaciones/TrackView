'use client';

import { useState, type FormEvent } from 'react';
import { Icon } from './Icons';
import { MODO_PRUEBA, signIn, supabaseConfigurado, type AuthUser } from '@/lib/auth';

export default function Login({ onLogin }: { onLogin: (u: AuthUser) => void }) {
  const [usuario, setUsuario] = useState('');
  const [clave, setClave] = useState('');
  const [msg, setMsg] = useState('');
  const [visible, setVisible] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  async function entrar(e: FormEvent) {
    e.preventDefault();
    setOcupado(true);
    setMsg('');
    try {
      const u = await signIn(usuario, clave);
      onLogin(u);
    } catch (error) {
      setMsg(error instanceof Error ? error.message : 'No se pudo iniciar sesión.');
    } finally {
      setOcupado(false);
    }
  }

  return (
    <section id="login">
      <span className="glow g1" />
      <span className="glow g2" />
      <svg className="hills" viewBox="0 0 800 300" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 300V190l120-70 90 60 120-110 130 120 110-70 230 110v70z" fill="#1a2250" opacity=".55" />
        <path d="M0 300V230l140-60 110 50 150-80 160 90 240-50v120z" fill="#10163a" opacity=".8" />
      </svg>
      <form className="glass-card" id="loginForm" onSubmit={entrar} autoComplete="off">
        <div className="brand">
          <Icon name="i-logo" />
          <b>Seguridad Patrimonial</b>
        </div>
        <div className="finger-wrap">
          <i /><i /><i /><i />
          <button type="button" className="finger" id="fingerBtn" aria-label="Acceder con huella" disabled>
            <Icon name="i-finger" />
          </button>
        </div>
        <div className="hint" id="hint">Próximamente</div>
        <div className="divider"><span /></div>
        <label className="gfield">
          <Icon name="i-user" />
          <input id="user" placeholder="Usuario" aria-label="Usuario" value={usuario}
            onChange={(e) => setUsuario(e.target.value)} />
        </label>
        <label className="gfield">
          <Icon name="i-lock" />
          <input id="pass" type={visible ? 'text' : 'password'} placeholder="Contraseña"
            aria-label="Contraseña" value={clave} onChange={(e) => setClave(e.target.value)} />
          <button type="button" id="eye" aria-label="Mostrar contraseña" onClick={() => setVisible(!visible)}>
            <Icon name={visible ? 'i-eyeoff' : 'i-eye'} />
          </button>
        </label>
        <button className="go" type="submit" aria-label="Ingresar" disabled={ocupado}>
          <Icon name="i-arrow" />
          <span>{ocupado ? 'Ingresando…' : 'Ingresar'}</span>
        </button>
        <div className="msg" id="msg" role="alert">{msg}</div>
        {supabaseConfigurado
          ? <div className="demo-note">Conexión segura activa</div>
          : MODO_PRUEBA
            ? <div className="demo-note">AMBIENTE DE PRUEBA · datos de ejemplo, no se guarda nada</div>
            : <div className="demo-note">Acceso de demostración (no es seguridad real)</div>}
      </form>
    </section>
  );
}
