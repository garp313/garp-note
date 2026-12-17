import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';

// Mantém a sessão (cookies) atualizada e bloqueia /api/* sem login completo
// (senha + código de verificação) de um usuário autorizado.
export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const isApi = request.nextUrl.pathname.startsWith('/api/');

  if (!url || !key) {
    return isApi ? NextResponse.json({ error: 'Não autorizado' }, { status: 401 }) : response;
  }

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (cookiesToSet) => {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  const { data: { user } } = await supabase.auth.getUser();

  if (isApi) {
    const deny = () => NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    if (!user) return deny();
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal?.currentLevel !== 'aal2') return deny();
    const { data: allowed, error } = await supabase.rpc('is_allowed');
    if (error || allowed !== true) return deny();
  }

  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:ico|png|svg|jpg|jpeg|webp)$).*)'],
};
