import {useId, useState} from 'react';
import PhoneInput, {getCountryCallingCode} from 'react-phone-number-input';
import 'react-phone-number-input/style.css';

function CountrySelect({value, onChange, options, disabled, readOnly}) {
  return (
    <select aria-label="Country calling code" className="country-code-select" value={value || ''} disabled={disabled || readOnly} onChange={event => onChange(event.target.value || undefined)}>
      {options.filter(option => option.value).map(({value: country, label}) => (
        <option key={country} value={country}>{country} +{getCountryCallingCode(country)} - {label}</option>
      ))}
    </select>
  );
}

export function ContactField({label, value, onChange, required = false}) {
  const id = useId();
  return (
    <div className="contact-field">
      <label htmlFor={id}>{label}</label>
      <PhoneInput id={id} countrySelectComponent={CountrySelect} international={false} defaultCountry="PH" countryCallingCodeEditable={false} value={value || undefined} onChange={number => onChange(number || '')} required={required} autoComplete="tel" placeholder="Phone number"/>
    </div>
  );
}

export function PasswordField({label, value, onChange, autoComplete = 'new-password', placeholder, required = true}) {
  const [visible, setVisible] = useState(false);
  const id = useId();
  const action = visible ? 'Hide' : 'Show';
  return (
    <div className="password-field">
      <label htmlFor={id}>{label}</label>
      <div className="password-input">
        <input id={id} required={required} type={visible ? 'text' : 'password'} minLength={8} maxLength={128} autoComplete={autoComplete} placeholder={placeholder} value={value} onChange={onChange}/>
        <button type="button" aria-label={action + ' ' + label.toLowerCase()} aria-pressed={visible} onClick={() => setVisible(current => !current)}>{action}</button>
      </div>
    </div>
  );
}

const selfieTypes = ['image/jpeg', 'image/png', 'image/webp'];

export function SelfieField({form, setForm, existingSelfieUrl}) {
  const [error, setError] = useState('');
  const preview = form.selfie || existingSelfieUrl;

  function select(event) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    setForm(current => ({...current, selfie:''}));
    setError('');
    input.setCustomValidity('');
    if (!file) return;
    if (!selfieTypes.includes(file.type) || file.size > 2 * 1024 * 1024) {
      input.setCustomValidity('Choose a JPEG, PNG, or WebP image no larger than 2 MB.');
      setError(input.validationMessage);
      return;
    }

    input.setCustomValidity('Please wait for the image to load.');
    const reader = new FileReader();
    reader.onload = () => {
      if (input.files?.[0] !== file) return;
      setForm(current => ({...current, selfie:reader.result}));
      input.setCustomValidity('');
    };
    reader.onerror = () => {
      if (input.files?.[0] !== file) return;
      input.setCustomValidity('Could not read the image. Please try again.');
      setError(input.validationMessage);
    };
    reader.readAsDataURL(file);
  }

  return (
    <div className="selfie-field">
      <label>Selfie image
        <input type="file" accept={selfieTypes.join(',')} capture="user" required={!preview} onChange={select}/>
      </label>
      <p>Choose a clear photo of yourself (JPEG, PNG, or WebP, up to 2 MB).</p>
      {error && <div className="form-error" role="alert">{error}</div>}
      {preview && <img className="selfie-preview" src={preview} alt="Your selfie"/>}
    </div>
  );
}

const vehicleTypes = ['Truck', 'Car', 'Van', 'Motorcycle', 'Other'];

export function VehicleFields({form, setForm}) {
  const update = event => {
    const {name, value} = event.target;
    setForm(current => ({...current, [name]:value}));
  };

  return (
    <>
      <label>Vehicle type
        <select name="vehicleType" required value={form.vehicleType || ''} onChange={update}>
          <option value="">Select vehicle type</option>
          {vehicleTypes.map(type => <option key={type} value={type}>{type}</option>)}
        </select>
      </label>
      {form.vehicleType === 'Other' && <label>Specify vehicle type
        <input name="otherVehicleType" required maxLength={50} value={form.otherVehicleType || ''} onChange={update}/>
      </label>}
      <label>Vehicle make and model
        <input name="vehicleModel" required maxLength={100} placeholder="e.g. Toyota Hiace" value={form.vehicleModel || ''} onChange={update}/>
      </label>
      <label>Plate number
        <input name="vehiclePlate" required maxLength={30} value={form.vehiclePlate || ''} onChange={update}/>
      </label>
    </>
  );
}

export const profilePayload = form => ({
  ...form,
  vehicleType: form.vehicleType === 'Other' ? (form.otherVehicleType || '').trim() : form.vehicleType,
});
