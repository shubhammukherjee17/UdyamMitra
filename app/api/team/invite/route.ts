import { NextRequest, NextResponse } from 'next/server';
import { sendTeamInviteEmail, isSmtpConfigured, resolveBaseUrl } from '@/lib/email/mailer';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { 
      email, 
      roleTitle = 'Team Member', 
      businessName = 'Our Business', 
      inviterName = 'Administrator',
      appUrl: clientAppUrl
    } = body;

    if (!email || !email.includes('@')) {
      return NextResponse.json(
        { success: false, error: 'Valid email address is required.' },
        { status: 400 }
      );
    }

    // Determine production base URL from client, proxy headers, or server environment
    let candidateUrl = clientAppUrl;
    if (!candidateUrl) {
      const forwardedHost = req.headers.get('x-forwarded-host');
      const forwardedProto = req.headers.get('x-forwarded-proto') || 'https';
      if (forwardedHost) {
        candidateUrl = `${forwardedProto}://${forwardedHost}`;
      } else {
        const host = req.headers.get('host');
        if (host && !host.includes('localhost') && !host.includes('127.0.0.1')) {
          candidateUrl = `https://${host}`;
        } else {
          const origin = req.headers.get('origin') || req.headers.get('referer');
          if (origin) {
            candidateUrl = origin;
          }
        }
      }
    }

    const appUrl = resolveBaseUrl(candidateUrl);
    const loginUrl = `${appUrl}/login?email=${encodeURIComponent(email)}`;
    const emailSubject = `Invitation: Join ${businessName} on UdyamMitra`;
    const emailBody = `Hello,\n\nYou have been invited by ${inviterName} to join the team for ${businessName} on UdyamMitra as ${roleTitle}.\n\nTo accept and access your team workspace, open our website directly:\n${appUrl}\n\nSign in with your email (${email}) to automatically activate your team permissions.\n\nWelcome aboard,\nUdyamMitra Team`;

    // Always prepare a 1-click Web Gmail compose link with production website URL
    const gmailComposeUrl = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(
      email
    )}&su=${encodeURIComponent(emailSubject)}&body=${encodeURIComponent(emailBody)}`;

    // Check if SMTP credentials exist
    const configured = isSmtpConfigured();

    if (!configured) {
      return NextResponse.json({
        success: false,
        configured: false,
        message: 'SMTP credentials (SMTP_USER / SMTP_PASS) are not set in environment.',
        appUrl,
        loginUrl,
        gmailComposeUrl,
      });
    }

    // Dispatch via Nodemailer / SMTP
    const result = await sendTeamInviteEmail({
      to: email,
      roleTitle,
      businessName,
      inviterName,
      appUrl,
    });

    if (result.success) {
      return NextResponse.json({
        success: true,
        configured: true,
        message: `Invitation email sent successfully to ${email}!`,
        appUrl,
        loginUrl,
        gmailComposeUrl,
      });
    } else {
      return NextResponse.json({
        success: false,
        configured: true,
        error: result.error,
        message: `Failed to deliver email via SMTP: ${result.error}`,
        appUrl,
        loginUrl,
        gmailComposeUrl,
      });
    }
  } catch (error: any) {
    console.error('Error in /api/team/invite:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}
