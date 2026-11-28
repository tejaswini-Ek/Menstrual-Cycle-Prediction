
import { useId } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { useState } from 'react';

export default function FormField({
  label,
  error,
  hint,
  type = 'text',
  id,
  className = '',
  ...props
}) {
  const generatedId = useId();
  const fieldId = id || generatedId;
  const [showPassword, setShowPassword] = useState(false);

  const isPassword = type === 'password';
  const inputType =
    isPassword && showPassword ? 'text' : type;

  return (
    <div className={`form-field ${className}`}>
      <label htmlFor={fieldId}>{label}</label>

      <div className="form-input-wrap">
        <input
          id={fieldId}
          type={inputType}
          aria-invalid={Boolean(error)}
          aria-describedby={
            error
              ? `${fieldId}-error`
              : hint
                ? `${fieldId}-hint`
                : undefined
          }
          {...props}
        />

        {isPassword && (
          <button
            type="button"
            className="password-toggle"
            aria-label={
              showPassword ? 'Hide password' : 'Show password'
            }
            onClick={() => setShowPassword((previous) => !previous)}
          >
            {showPassword ? (
              <EyeOff size={18} />
            ) : (
              <Eye size={18} />
            )}
          </button>
        )}
      </div>

      {hint && !error && (
        <small id={`${fieldId}-hint`} className="field-hint">
          {hint}
        </small>
      )}

      {error && (
        <small
          id={`${fieldId}-error`}
          className="field-error"
          role="alert"
        >
          {error}
        </small>
      )}
    </div>
  );
}
