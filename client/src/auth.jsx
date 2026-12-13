import {useState} from 'react';
import {ArrowRight} from 'lucide-react';
import {ContactField, PasswordField, SelfieField, VehicleFields, profilePayload} from './account-fields.jsx';
import {BrandLogo} from './brand.jsx';
import './auth.css';

export function Auth({api, onAuthenticated}) {
  const [register, setRegister] = useState(false);
  const [form, setForm] = useState({name:'', email:'', password:'', phone:''});
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const updateField = (key, value) => setForm(current => ({...current, [key]:value}));

  async function submit(event) {
    event.preventDefault();
    setError('');
    if (register && form.password !== confirmation) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const result = await api(register ? '/auth/register' : '/auth/login', {
        method:'POST',
        body:JSON.stringify(register ? profilePayload(form) : form),
      });
      onAuthenticated(result.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function switchMode() {
    setRegister(current => !current);
    setConfirmation('');
    setError('');
  }

  return (
    <main className="auth-page auth-entry">
      <div className="auth-shell">
        <div className="auth-story">
          <BrandLogo/>
          <div className="story-copy">
            <div className="story-label"><span/> YOUR DISPATCH WORKSPACE</div>
            <h1>Keep your cargo<br/><em>moving forward.</em></h1>
            <p>From the first pickup to the final delivery, stay connected to every trip.</p>
          </div>
          <div className="story-footer"><span>Built for the road ahead.</span><span>01 / 01</span></div>
        </div>
        <section className="auth-side" aria-labelledby="auth-title">
          <div className="auth-form-wrap">
            <div className="auth-mobile-logo"><BrandLogo/></div>
            <span className="auth-kicker">WELCOME TO EHNCOR</span>
            <h2 id="auth-title">{register ? 'Create your account' : 'Welcome back'}</h2>
            <p className="auth-intro">{register
              ? 'Create your driver account. Dispatcher accounts are created by an admin.'
              : 'Sign in to manage your dispatch workspace.'}</p>
            <form onSubmit={submit}>
              {register && <>
                <label>Full name
                  <input required maxLength={100} autoComplete="name" placeholder="Your full name" value={form.name} onChange={event => updateField('name', event.target.value)}/>
                </label>
                <ContactField label="Primary contact number" required value={form.phone} onChange={value => updateField('phone', value)}/>
                <ContactField label="Second contact number (optional)" value={form.secondaryPhone} onChange={value => updateField('secondaryPhone', value)}/>
                <VehicleFields form={form} setForm={setForm}/>
                <SelfieField form={form} setForm={setForm}/>
              </>}
              <label>Email address
                <input required type="email" maxLength={190} autoComplete="email" placeholder="you@example.com" value={form.email} onChange={event => updateField('email', event.target.value)}/>
              </label>
              <PasswordField label="Password" autoComplete={register ? 'new-password' : 'current-password'} placeholder={register ? 'At least 8 characters' : 'Enter your password'} value={form.password} onChange={event => updateField('password', event.target.value)}/>
              {register && <PasswordField label="Re-enter password" placeholder="Re-enter your password" value={confirmation} onChange={event => setConfirmation(event.target.value)}/>}
              {error && <div className="auth-error" role="alert">{error}</div>}
              <button className="primary full auth-submit" disabled={busy}>
                {busy ? 'Please wait...' : register ? 'Create account' : 'Sign in'} <ArrowRight size={16} aria-hidden="true"/>
              </button>
            </form>
            <p className="auth-switch">
              {register ? 'Already have an account?' : 'New to Ehncor?'}{' '}
              <button type="button" onClick={switchMode}>{register ? 'Sign in' : 'Create an account'}</button>
            </p>
          </div>
          <div className="auth-bottom">EHNCOR <span>KEEPING CARGO CONNECTED</span></div>
        </section>
      </div>
    </main>
  );
}
